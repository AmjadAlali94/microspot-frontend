// libs/micropolis/src/lib/modules/map/core/fleet-layers.ts
// Framework-free dummy-fleet MAP layers — legacy map-main.js _dm* map block
// (v1105 fleet + v1106 "speaks the app's visual language", lines 5814–6161).
// Two clustered GeoJSON sources reuse the real network's recipes verbatim:
//   dm-cams — street + outdoor cameras (badge pins past the cluster gate)
//   dm-bld  — towers (bubble clusters at low zoom → HTML pills past it)
// ENGINE-BLIND BY CONSTRUCTION: everything routes to deps callbacks; this
// class never touches the camera store and never talks to the engine.
import mapboxgl from 'mapbox-gl';
import { TreeCamRecord } from './models/map-tree.model';
import { BADGE_ALT, CAM_GLYPH_PATH } from './badge-assets';

export interface FleetCamOpen {
  name: string;
  sub: string;
  stream: string;
  lngLat: [number, number];
}

export interface FleetLayersDeps {
  /** expanded fleet records (FleetService.records — immutable dataset) */
  records: TreeCamRecord[];
  /** street/outdoor pin click → fly + engine-blind live popup */
  onOpenCam: (cam: FleetCamOpen) => void;
  /** tower pill / probe click → the building journey */
  onOpenTower: (gId: string, lng: number, lat: number) => void;
  /** gIds owned by REAL store building markers — pills skip them (v1106) */
  realGIds: () => Set<string>;
  /** shared stem projection (controller.buildingTailPx — legacy _buildingTailPx) */
  buildingTailPx: (lng: number, lat: number) => number;
}

type GJ = GeoJSON.FeatureCollection;

const CAM_LAYER_IDS = [
  'dm-clusters-glow',
  'dm-clusters',
  'dm-cluster-count',
  'dm-bld-clusters-glow',
  'dm-bld-clusters',
  'dm-bld-cluster-count',
  'dm-bld-pt',
  'dm-cams-pt-probe',
  'dm-cams-pt',
];
export const FLEET_LAYER_IDS = CAM_LAYER_IDS;

export class FleetLayers {
  private map: mapboxgl.Map;
  private deps: FleetLayersDeps;
  private wired = false;
  private offs: Array<() => void> = [];
  private camsGJ: GJ | null = null;
  private bldGJ: GJ | null = null;
  private chipMarkers: Record<
    string,
    { mk: mapboxgl.Marker; tail: HTMLElement | null; lng: number; lat: number }
  > = {};
  private onMoveEnd = () => this.refreshChips();
  private onIdle = () => this.refreshChips();
  private onRender = () => this.tickTails();

  constructor(map: mapboxgl.Map, deps: FleetLayersDeps) {
    this.map = map;
    this.deps = deps;
  }

  // ── GeoJSON builders ──────────────────────────────────────────────────────

  /** legacy _dmGeoJSON: street + outdoor points, numeric ids from 1,000,000
   *  (featureState-safe, no camIdx collisions). compass (street cams) =
   *  travel bearing of the road segment so the red wedge points along the
   *  road — the expanded records don't carry it, so it is derived from the
   *  NEXT point of the same road in the records array (records of one road
   *  are contiguous, in point order); the last point uses the PREVIOUS one
   *  with the direction flipped (legacy 5822–5826 q/sign rule verbatim). */
  private camsGeoJSON(): GJ {
    const recs = this.deps.records;
    const feats: GeoJSON.Feature[] = [];
    let fid = 1000000;
    for (let i = 0; i < recs.length; i++) {
      const r = recs[i];
      if (r.type === 'in' || r.lng == null || r.lat == null) continue;
      const props: Record<string, unknown> = {
        offline: 0,
        name: r.name,
        // legacy _dmResolveFeature: venue / road only, no area segment (keeps
        // the pin popup title identical to the drawer-tree play path)
        sub: r.type === 'out' ? r.venue || 'Outdoor' : r.roadName || 'Road',
        stream: r.stream || '',
      };
      if (r.type === 'st') {
        const nxt =
          i + 1 < recs.length && recs[i + 1].rId === r.rId ? recs[i + 1] : null;
        const prv = i > 0 && recs[i - 1].rId === r.rId ? recs[i - 1] : null;
        const q = nxt || prv;
        let compass = 0;
        if (q && q.lng != null && q.lat != null) {
          const sign = nxt ? 1 : -1;
          const dx = (q.lng - r.lng) * sign;
          const dy = (q.lat - r.lat) * sign;
          compass = Math.round(
            ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360
          );
        }
        props['compass'] = compass;
        props['fov'] = 70;
      }
      feats.push({
        type: 'Feature',
        id: fid++,
        properties: props as GeoJSON.GeoJsonProperties,
        geometry: { type: 'Point', coordinates: [r.lng, r.lat] },
      });
    }
    return { type: 'FeatureCollection', features: feats };
  }

  /** legacy _dmBldGeoJSON: one feature per TOWER (indoor records grouped by
   *  gId), n = total cams, ids from 2,000,000. name/lng/lat baked into props
   *  so the pill manager needs no payload lookup. */
  private bldGeoJSON(): GJ {
    const groups: Record<
      string,
      { gId: string; name: string; lng: number; lat: number; n: number }
    > = {};
    const order: string[] = [];
    for (const r of this.deps.records) {
      if (r.type !== 'in' || r.gId == null || r.bLng == null || r.bLat == null)
        continue;
      let g = groups[r.gId];
      if (!g) {
        g = groups[r.gId] = {
          gId: r.gId,
          name: r.bName || 'Tower ' + r.gId,
          lng: r.bLng,
          lat: r.bLat,
          n: 0,
        };
        order.push(r.gId);
      }
      g.n++;
    }
    return {
      type: 'FeatureCollection',
      features: order.map((gId, i) => {
        const g = groups[gId];
        return {
          type: 'Feature',
          id: 2000000 + i,
          properties: {
            n: g.n,
            gId: g.gId,
            name: g.name,
            lng: g.lng,
            lat: g.lat,
          },
          geometry: { type: 'Point', coordinates: [g.lng, g.lat] },
        } as GeoJSON.Feature;
      }),
    };
  }

  // ── install (idempotent — re-run after every setupCameraNetwork) ─────────

  /** legacy _dmInstallLayer. The controller re-runs setupCameraNetwork on
   *  style.load (a style wipe drops custom sources/layers); its
   *  onNetworkReady callback is the re-install hook — the legacy equivalent
   *  of the style.load + 400ms retry. Returns false when preconditions
   *  aren't met yet (next onNetworkReady retries). */
  install(): boolean {
    const map = this.map;
    try {
      if (map.getSource('dm-cams')) return true;
      // the badge icons are registered by setupCameraNetwork — install after
      if (!map.hasImage || !map.hasImage('badge-online')) return false;
      if (!this.camsGJ) this.camsGJ = this.camsGeoJSON();
      if (!this.bldGJ) this.bldGJ = this.bldGeoJSON();

      map.addSource('dm-cams', {
        type: 'geojson',
        data: this.camsGJ,
        cluster: true,
        clusterRadius: 55,
        clusterMaxZoom: 16,
      });
      map.addSource('dm-bld', {
        type: 'geojson',
        data: this.bldGJ,
        cluster: true,
        clusterRadius: 55,
        clusterMaxZoom: 16,
        clusterProperties: { sum: ['+', ['get', 'n']] },
      });

      // ── cluster bubbles: the NETWORK's own recipe, verbatim
      //    (installClusterLayers / legacy 6067–6099) ──
      map.addLayer({
        id: 'dm-clusters-glow',
        type: 'circle',
        source: 'dm-cams',
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': '#2563EB',
          'circle-radius': [
            'step',
            ['get', 'point_count'],
            28,
            100,
            36,
            1000,
            46,
            10000,
            58,
          ],
          'circle-opacity': 0.15,
          'circle-blur': 0.6,
          'circle-emissive-strength': 1,
        },
      });
      map.addLayer({
        id: 'dm-clusters',
        type: 'circle',
        source: 'dm-cams',
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': '#2563EB',
          'circle-radius': [
            'step',
            ['get', 'point_count'],
            18,
            100,
            24,
            1000,
            30,
            10000,
            38,
          ],
          'circle-stroke-width': 2,
          'circle-stroke-color': 'rgba(255,255,255,0.45)',
          'circle-opacity': 0.95,
          'circle-emissive-strength': 1,
        },
      });
      map.addLayer({
        id: 'dm-cluster-count',
        type: 'symbol',
        source: 'dm-cams',
        filter: ['has', 'point_count'],
        layout: {
          'text-field': ['get', 'point_count_abbreviated'],
          'text-font': ['Open Sans Bold', 'Arial Unicode MS Bold'],
          'text-size': 12,
          'text-allow-overlap': true,
        },
        paint: { 'text-color': '#fff', 'text-emissive-strength': 1 },
      });
      // tower bubbles count CAMERAS (sum of n), stepped + k-abbreviated like
      // the network's (legacy 6087–6099 verbatim)
      map.addLayer({
        id: 'dm-bld-clusters-glow',
        type: 'circle',
        source: 'dm-bld',
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': '#2563EB',
          'circle-radius': [
            'step',
            ['get', 'sum'],
            28,
            100,
            36,
            1000,
            46,
            10000,
            58,
          ],
          'circle-opacity': 0.15,
          'circle-blur': 0.6,
          'circle-emissive-strength': 1,
        },
      });
      map.addLayer({
        id: 'dm-bld-clusters',
        type: 'circle',
        source: 'dm-bld',
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': '#2563EB',
          'circle-radius': [
            'step',
            ['get', 'sum'],
            18,
            100,
            24,
            1000,
            30,
            10000,
            38,
          ],
          'circle-stroke-width': 2,
          'circle-stroke-color': 'rgba(255,255,255,0.45)',
          'circle-opacity': 0.95,
          'circle-emissive-strength': 1,
        },
      });
      map.addLayer({
        id: 'dm-bld-cluster-count',
        type: 'symbol',
        source: 'dm-bld',
        filter: ['has', 'point_count'],
        layout: {
          'text-field': [
            'case',
            ['<', ['get', 'sum'], 1000],
            ['to-string', ['get', 'sum']],
            [
              'concat',
              ['to-string', ['/', ['round', ['/', ['get', 'sum'], 100]], 10]],
              'k',
            ],
          ],
          'text-font': ['Open Sans Bold', 'Arial Unicode MS Bold'],
          'text-size': 12,
          'text-allow-overlap': true,
        },
        paint: { 'text-color': '#fff', 'text-emissive-strength': 1 },
      });
      // unclustered tower probe (invisible — pills are HTML markers on top)
      map.addLayer({
        id: 'dm-bld-pt',
        type: 'circle',
        source: 'dm-bld',
        filter: ['!', ['has', 'point_count']],
        paint: { 'circle-radius': 4, 'circle-opacity': 0 },
      });

      // ── unclustered cams = the REAL camera badge pin (installBadgeLayers
      //    recipe; 'badge-online' literal — the fleet is never offline).
      //    Probe twin at occlusion 0 / pin at 0.15 so the stems overlay's
      //    future occlusion diff has both (legacy 6110–6121). ──
      map.addLayer({
        id: 'dm-cams-pt-probe',
        type: 'symbol',
        source: 'dm-cams',
        filter: ['!', ['has', 'point_count']],
        layout: {
          'icon-image': 'badge-online',
          'icon-anchor': 'center',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'icon-size': 1,
        },
        paint: { 'symbol-z-offset': BADGE_ALT, 'icon-occlusion-opacity': 0 },
      });
      map.addLayer({
        id: 'dm-cams-pt',
        type: 'symbol',
        source: 'dm-cams',
        filter: ['!', ['has', 'point_count']],
        layout: {
          'icon-image': 'badge-online',
          'icon-anchor': 'center',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'icon-size': 1,
        },
        paint: { 'symbol-z-offset': BADGE_ALT, 'icon-occlusion-opacity': 0.15 },
      });

      this.wire();
      this.refreshChips();
      return true;
    } catch {
      return false;
    }
  }

  // ── interactions (bound ONCE — map.on(type, layer) survives style wipes) ──

  private wire(): void {
    if (this.wired) return;
    this.wired = true;
    const map = this.map;
    const on = (
      ev: 'click' | 'mouseenter' | 'mouseleave' | 'mousemove',
      layer: string,
      fn: (e: mapboxgl.MapLayerMouseEvent) => void
    ): void => {
      map.on(ev, layer, fn);
      this.offs.push(() => map.off(ev, layer, fn));
    };

    // clusters expand (legacy 6124–6132: zoom +0.4, 600ms)
    const expand = (src: string) => (e: mapboxgl.MapLayerMouseEvent) => {
      const f = e.features && e.features[0];
      if (!f) return;
      (map.getSource(src) as mapboxgl.GeoJSONSource).getClusterExpansionZoom(
        (f.properties as { cluster_id: number }).cluster_id,
        (err, z) => {
          if (err) return;
          map.easeTo({
            center: (f.geometry as GeoJSON.Point).coordinates as [
              number,
              number
            ],
            zoom: (z ?? map.getZoom()) + 0.4,
            duration: 600,
          });
        }
      );
    };
    on('click', 'dm-clusters', expand('dm-cams'));
    on('click', 'dm-bld-clusters', expand('dm-bld'));

    // camera pin → the NORMAL live popup (via deps — engine-blind path)
    on('click', 'dm-cams-pt', (e) => {
      const f = e.features && e.features[0];
      if (!f) return;
      const p = (f.properties || {}) as {
        name?: string;
        sub?: string;
        stream?: string;
      };
      const c = (f.geometry as GeoJSON.Point).coordinates;
      this.deps.onOpenCam({
        name: p.name || 'Cam',
        sub: p.sub || '',
        stream: p.stream || '',
        lngLat: [c[0], c[1]],
      });
    });
    // tower probe → the building journey (pills usually cover it, but the
    // invisible circle is still hit-testable between pill refreshes)
    on('click', 'dm-bld-pt', (e) => {
      const f = e.features && e.features[0];
      if (!f) return;
      const p = (f.properties || {}) as {
        gId?: string | number;
        lng?: number;
        lat?: number;
      };
      if (p.gId == null || p.lng == null || p.lat == null) return;
      this.deps.onOpenTower(String(p.gId), Number(p.lng), Number(p.lat));
    });

    ['dm-clusters', 'dm-bld-clusters', 'dm-cams-pt'].forEach((l) => {
      on('mouseenter', l, () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      on('mouseleave', l, () => {
        map.getCanvas().style.cursor = '';
      });
    });

    // hover featureState on the dm-cams SOURCE — the stems overlay reads
    // {hover} off f.source dynamically (the v1106 fixed-source bug is not
    // reproduced here), so the breathing ring works on fleet pins too.
    let hovered: number | string | null = null;
    const setHover = (id: number | string | null) => {
      if (hovered === id) return;
      if (hovered != null) {
        try {
          map.setFeatureState(
            { source: 'dm-cams', id: hovered },
            { hover: false }
          );
        } catch {
          /* source mid-rebuild */
        }
      }
      hovered = id;
      if (id != null) {
        try {
          map.setFeatureState({ source: 'dm-cams', id }, { hover: true });
        } catch {
          /* source mid-rebuild */
        }
      }
      map.triggerRepaint();
    };
    on('mousemove', 'dm-cams-pt', (e) => {
      const f = e.features && e.features[0];
      setHover(f && f.id != null ? f.id : null);
    });
    on('mouseleave', 'dm-cams-pt', () => setHover(null));

    // tower pills: refresh on movement, tails track pitch/zoom each frame
    // (legacy _dmPillsBound block, bound once)
    map.on('moveend', this.onMoveEnd);
    map.on('idle', this.onIdle);
    map.on('render', this.onRender);
    this.offs.push(() => {
      map.off('moveend', this.onMoveEnd);
      map.off('idle', this.onIdle);
      map.off('render', this.onRender);
    });
  }

  // ── tower pills past the cluster gate (legacy _dmBldPills 5987–6034) ─────

  private refreshChips(): void {
    const map = this.map;
    const want = new Map<
      string,
      { name: string; n: number; lng: number; lat: number }
    >();
    let gateOpen = false;
    try {
      gateOpen = map.getZoom() >= 16.05 && !!map.getLayer('dm-bld-pt');
    } catch {
      gateOpen = false;
    }
    if (gateOpen) {
      let feats: mapboxgl.MapboxGeoJSONFeature[] = [];
      try {
        feats = map.queryRenderedFeatures({ layers: ['dm-bld-pt'] });
      } catch {
        feats = [];
      }
      // real building badges (the store fleet) own their gIds — skip those
      const realG = this.deps.realGIds();
      for (const f of feats) {
        if (want.size >= 140) break; // legacy cap
        const p = (f.properties || {}) as {
          gId?: string | number;
          n?: number;
          name?: string;
          lng?: number;
          lat?: number;
        };
        if (p.gId == null || p.lng == null || p.lat == null) continue;
        const gId = String(p.gId);
        if (realG.has(gId)) continue;
        if (!want.has(gId))
          want.set(gId, {
            name: String(p.name || ''),
            n: Number(p.n) || 0,
            lng: Number(p.lng),
            lat: Number(p.lat),
          });
      }
    }
    // drop stale pills
    for (const gId of Object.keys(this.chipMarkers)) {
      if (!want.has(gId)) {
        try {
          this.chipMarkers[gId].mk.remove();
        } catch {
          /* gone */
        }
        delete this.chipMarkers[gId];
      }
    }
    // spawn missing pills — the EXACT .bld-cluster markup the controller's
    // renderBuildingClusters uses (v1067 badge)
    want.forEach((w, gId) => {
      if (this.chipMarkers[gId]) return;
      const el = document.createElement('div');
      el.className = 'bld-cluster-marker';
      el.innerHTML =
        '<div class="bld-cluster-inner">' +
        '<svg class="bld-cluster-cam" viewBox="4 4 12 12" xmlns="http://www.w3.org/2000/svg"><path d="' +
        CAM_GLYPH_PATH +
        '"/></svg>' +
        '<span class="bld-cluster-count">' +
        w.n +
        '</span></div>' +
        '<div class="bld-cluster-tail"></div>';
      if (w.name)
        el.title = w.name + ' · ' + w.n + (w.n === 1 ? ' camera' : ' cameras');
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.deps.onOpenTower(gId, w.lng, w.lat);
      });
      try {
        const mk = new mapboxgl.Marker({ element: el, anchor: 'bottom' })
          .setLngLat([w.lng, w.lat])
          .addTo(map);
        this.chipMarkers[gId] = {
          mk,
          tail: el.querySelector('.bld-cluster-tail'),
          lng: w.lng,
          lat: w.lat,
        };
      } catch {
        /* marker add failed */
      }
    });
  }

  /** legacy _dmUpdatePillTails — per-frame tail height via the shared
   *  building projection, clamped 6–26px. */
  private tickTails(): void {
    for (const gId of Object.keys(this.chipMarkers)) {
      const rec = this.chipMarkers[gId];
      if (!rec.tail) continue;
      const px = this.deps.buildingTailPx(rec.lng, rec.lat);
      rec.tail.style.height = Math.max(6, Math.min(26, px)) + 'px';
    }
  }

  // ── teardown ──────────────────────────────────────────────────────────────

  destroy(): void {
    for (const off of this.offs) {
      try {
        off();
      } catch {
        /* map already torn down */
      }
    }
    this.offs = [];
    this.wired = false;
    for (const gId of Object.keys(this.chipMarkers)) {
      try {
        this.chipMarkers[gId].mk.remove();
      } catch {
        /* gone */
      }
    }
    this.chipMarkers = {};
    const map = this.map;
    try {
      CAM_LAYER_IDS.forEach((id) => {
        if (map.getLayer(id)) map.removeLayer(id);
      });
      ['dm-cams', 'dm-bld'].forEach((id) => {
        if (map.getSource(id)) map.removeSource(id);
      });
    } catch {
      /* map already torn down */
    }
  }
}
