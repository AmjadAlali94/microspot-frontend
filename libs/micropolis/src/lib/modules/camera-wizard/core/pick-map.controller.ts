/* Framework-free controller for the location-pick map (robots controller
   pattern) — the wizard owns its OWN Mapbox instance (DECOMPOSITION D1; the
   legacy re-parented the app's shared map, which doesn't exist here yet).
   Ports from scripts/add-camera.js: corridors machinery 276-400, glass-badge
   marker 491-536 (glyph constant line 13), pink hint 387-400, anti-lost
   framing + nearest-centroid pick 706-761. The coverage cone is the
   map-main.js _previewRoadCone recipe ('255, 214, 10' gold) rendered as a
   flat sector polygon — the legacy gradient-quad canvas isn't ported. */
import mapboxgl from 'mapbox-gl';
import { buffer } from '@turf/buffer';
import { lineString } from '@turf/helpers';
import type { Feature, FeatureCollection } from 'geojson';
import { BuildingLite } from './models/camera.model';
import { GeoDatasetsService } from '../../shared-module/services/geo-datasets.service';

export interface PickMapOptions {
  token: string;
  geo: GeoDatasetsService;
  onRoadPlaced(p: { rId: string | null; lng: number; lat: number }): void;
  onRoadMoved(p: { rId: string | null; lng: number; lat: number }): void;
  onBuildingTapped(gId: string): void;
}

const ROAD_ZONE_SRC = 'acam-road-zones';
const ROAD_ZONE_FILL = 'acam-road-zones-fill';
const ROAD_ZONE_LINE = 'acam-road-zones-line';
const ROAD_CONE_SRC = 'acam-road-cone';
const ROAD_CONE_FILL = 'acam-road-cone-fill';
const ROAD_CONE_LINE = 'acam-road-cone-line';
const ROAD_MARGIN_M = 2; // fixed 2 m margin each side
const EMPTY_FC: FeatureCollection = { type: 'FeatureCollection', features: [] };

// v742: same camera glyph used by the map badges, for the road placement pin.
const ACAM_CAM_GLYPH =
  'M4.30907 9.30843L5.26711 5.40065C5.27666 5.36152 5.29391 5.32464 5.31786 5.29213C5.34182 5.25961 5.37202 5.2321 5.40672 5.21116C5.44143 5.19022 5.47997 5.17628 5.52012 5.17011C5.56028 5.16395 5.60127 5.16569 5.64074 5.17525L13.226 7.0022C13.2655 7.01166 13.3027 7.02875 13.3356 7.05248C13.3684 7.07621 13.3962 7.10613 13.4173 7.14051C13.4384 7.17489 13.4525 7.21306 13.4587 7.25285C13.4649 7.29263 13.4632 7.33323 13.4535 7.37234L13.2787 8.08414L14.3637 8.34513L15.1181 7.9489C15.2005 7.903 15.2947 7.88226 15.3889 7.88927C15.4831 7.89628 15.5731 7.93074 15.6476 7.98831C15.7221 8.04588 15.7778 8.12399 15.8076 8.21281C15.8374 8.30163 15.84 8.3972 15.8151 8.48749L15.1086 11.3584C15.0886 11.4499 15.0417 11.5336 14.9739 11.5988C14.906 11.6639 14.8202 11.7078 14.7273 11.7248C14.6343 11.7418 14.5384 11.7312 14.4515 11.6943C14.3647 11.6574 14.2908 11.5958 14.2391 11.5174L13.7601 10.8222L12.6751 10.5612L12.5003 11.273C12.4907 11.3121 12.4735 11.349 12.4495 11.3815C12.4256 11.414 12.3954 11.4416 12.3607 11.4625C12.326 11.4834 12.2874 11.4974 12.2473 11.5035C12.2071 11.5097 12.1661 11.508 12.1267 11.4984L8.98669 10.7415L7.91848 10.4829L4.5366 9.6762C4.45735 9.65707 4.38896 9.60766 4.34633 9.53877C4.30371 9.46987 4.29031 9.38708 4.30907 9.30843ZM6.11258 6.447C6.1769 6.4639 6.24485 6.46145 6.30777 6.43997C6.3707 6.4185 6.42574 6.37895 6.4659 6.32639C6.50607 6.27382 6.52953 6.2106 6.53331 6.14477C6.53708 6.07895 6.521 6.01351 6.48711 5.95677C6.45322 5.90003 6.40305 5.85456 6.34299 5.82616C6.28294 5.79775 6.2157 5.7877 6.14986 5.79727C6.08401 5.80684 6.02253 5.8356 5.97324 5.8799C5.92395 5.9242 5.88908 5.98202 5.87307 6.04602C5.8519 6.13062 5.86515 6.22007 5.90996 6.29508C5.95476 6.37009 6.02753 6.42465 6.11258 6.447ZM4.16537 12.3146V14.3005C4.16537 14.3534 4.18656 14.4041 4.22429 14.4415C4.26202 14.4788 4.3132 14.4998 4.36655 14.4998C4.55755 14.5004 4.74591 14.4556 4.9159 14.3694C5.08589 14.2831 5.23259 14.1578 5.34375 14.0039H8.45738C8.53932 14.0039 8.61791 13.9717 8.67585 13.9143C8.73379 13.8569 8.76634 13.779 8.76634 13.6979V11.0191L7.69813 10.7605V12.6183H5.33178C5.2947 12.5643 5.25303 12.5135 5.20723 12.4665C5.09573 12.3556 4.9632 12.2678 4.81727 12.2079C4.67135 12.1481 4.51491 12.1174 4.35697 12.1177C4.3057 12.1201 4.25731 12.1418 4.22169 12.1784C4.18607 12.2151 4.16592 12.2638 4.16537 12.3146Z';

export class PickMapController {
  private map: mapboxgl.Map | null = null;
  private env: 'indoor' | 'roads' = 'indoor';
  private buildings: BuildingLite[] = [];
  // v743: accumulate-only per session — nothing removed until wizard exit,
  // so zones never flicker away when the view changes.
  private zoneCache = new Map<string, Feature[]>();
  private roadsOn = false;
  private marker: mapboxgl.Marker | null = null;
  private placed: { rId: string | null; lng: number; lat: number } | null =
    null;
  private cone = { rotation: 0, fov: 90, range: 12 };
  private hintEl: HTMLDivElement | null = null;
  private hintTimer: ReturnType<typeof setTimeout> | null = null;
  private fitTimer: ReturnType<typeof setTimeout> | null = null;
  private destroyed = false;

  constructor(private host: HTMLElement, private opts: PickMapOptions) {}

  init(buildings: BuildingLite[] | null, env: 'indoor' | 'roads'): void {
    this.env = env;
    this.buildings = buildings || [];
    mapboxgl.accessToken = this.opts.token;
    const map = new mapboxgl.Map({
      container: this.host,
      style: 'mapbox://styles/mapbox/dark-v11',
      center: [55.3, 25.26],
      zoom: 11.5,
      attributionControl: false,
    });
    this.map = map;
    // v1029: never leave the user staring at a world map (legacy 721-742).
    // Our own map boots at 11.5 so this only triggers for a persisted camera.
    this.fitTimer = setTimeout(() => this.antiLostFit(), 120);
    map.on('click', (e) => {
      if (this.destroyed) return;
      if (this.env === 'roads') this.onRoadsClick(e);
      else this.onIndoorClick(e);
    });
    map.on('moveend', () => {
      if (!this.destroyed && this.roadsOn) this.buildRoadZones();
    });
  }

  private antiLostFit(): void {
    const map = this.map;
    if (!map || map.getZoom() >= 9.5) return;
    let minLng = Infinity,
      minLat = Infinity,
      maxLng = -Infinity,
      maxLat = -Infinity;
    for (const b of this.buildings) {
      if (b.lng == null || b.lat == null) continue;
      if (b.lng < minLng) minLng = b.lng;
      if (b.lng > maxLng) maxLng = b.lng;
      if (b.lat < minLat) minLat = b.lat;
      if (b.lat > maxLat) maxLat = b.lat;
    }
    try {
      if (isFinite(minLng)) {
        const drawerOn = this.env === 'indoor'; // the buildings drawer only exists indoors
        map.fitBounds(
          [
            [minLng, minLat],
            [maxLng, maxLat],
          ],
          {
            padding: {
              top: 90,
              bottom: 50,
              left: drawerOn ? 430 : 60,
              right: 60,
            },
            duration: 1100,
            maxZoom: 15,
            essential: true,
          }
        );
      } else {
        map.flyTo({
          center: [55.3, 25.26],
          zoom: 11.5,
          duration: 1100,
          essential: true,
        });
      }
    } catch {
      /* map torn down mid-frame */
    }
  }

  /* ── indoor: nearest-CENTROID pick (parity D8 — not a polygon hit-test) ── */

  private onIndoorClick(e: mapboxgl.MapMouseEvent): void {
    const lng = e.lngLat.lng,
      lat = e.lngLat.lat;
    let best: BuildingLite | null = null,
      bestD = Infinity;
    for (const b of this.buildings) {
      if (b.lng == null) continue;
      const d = (b.lng - lng) * (b.lng - lng) + (b.lat - lat) * (b.lat - lat);
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    if (best && bestD < 0.0000025) this.opts.onBuildingTapped(best.gId);
  }

  selectBuilding(b: BuildingLite): void {
    if (this.map && b.lng != null) {
      // v1030: no drop-pin — the zoom + confirm card are the selection cue
      this.map.flyTo({ center: [b.lng, b.lat], zoom: 17.5, duration: 700 });
    }
  }

  flyTo(lng: number, lat: number, zoom: number, duration = 1200): void {
    this.map?.flyTo({ center: [lng, lat], zoom, duration, essential: true });
    // roads mode: zones rebuild on the resulting moveend (handler is gated)
  }

  /* ── roads: corridor zones + placement ── */

  enterRoads(): void {
    this.env = 'roads';
    this.roadsOn = true;
    const map = this.map;
    if (!map) return;
    if (map.isStyleLoaded()) this.buildRoadZones();
    else
      map.once('load', () => {
        if (!this.destroyed) this.buildRoadZones();
      });
  }

  private buildRoadZones(): void {
    const map = this.map;
    if (!map || !map.isStyleLoaded()) return;
    if (map.getZoom() < 13) {
      // far out — don't scan (perf). Cached zones stay in the source; the
      // layer's own minzoom hides them until you zoom back in.
      return;
    }
    const G = this.opts.geo.geom;
    const z = map.getZoom();
    // v752: declutter — mid zoom shows majors only. hwIdx: 0 motorway … 13 service.
    const maxHw = z >= 15.5 ? 13 : z >= 14.5 ? 9 : 6;
    const b = map.getBounds();
    if (!b) return;
    const padX = (b.getEast() - b.getWest()) * 0.15;
    const padY = (b.getNorth() - b.getSouth()) * 0.15;
    const W = b.getWest() - padX,
      E = b.getEast() + padX;
    const S = b.getSouth() - padY,
      N = b.getNorth() + padY;
    const lineInView = (line: [number, number][]): boolean => {
      for (const pt of line) {
        if (pt[0] >= W && pt[0] <= E && pt[1] >= S && pt[1] <= N) return true;
      }
      return false;
    };
    let scanned = 0,
      added = 0;
    const CACHE_LIMIT = 6000; // stop adding new zones past this (perf guard)
    for (const id in G) {
      if (this.zoneCache.size >= CACHE_LIMIT) break;
      if (this.zoneCache.has(id)) continue; // already built — keep it
      const g = G[id];
      if (!g || !g[1]) continue;
      const hwIdx = g[0];
      if (hwIdx > maxHw) continue; // skip minor roads at this zoom
      let any = false;
      for (const line of g[1]) {
        if (line && line.length && lineInView(line)) {
          any = true;
          break;
        }
      }
      if (!any) continue;
      const halfW =
        this.opts.geo.roadWidthMeters(id, hwIdx) / 2 + ROAD_MARGIN_M;
      const parts: Feature[] = [];
      for (const line of g[1]) {
        if (!line || line.length < 2) continue;
        try {
          const buf = buffer(lineString(line), halfW, { units: 'meters' });
          if (buf && buf.geometry) {
            buf.properties = { rId: id, hw: hwIdx };
            parts.push(buf);
          }
        } catch {
          /* degenerate line — skip (legacy parity) */
        }
      }
      this.zoneCache.set(id, parts); // cache (even if empty, marks as done)
      added++;
      if (++scanned > 8000) break;
    }
    // Rebuild the FeatureCollection from the full cache (accumulated).
    const feats: Feature[] = [];
    for (const parts of this.zoneCache.values()) {
      for (const f of parts) feats.push(f);
    }
    const data: FeatureCollection = {
      type: 'FeatureCollection',
      features: feats,
    };
    const src = map.getSource(ROAD_ZONE_SRC) as
      | mapboxgl.GeoJSONSource
      | undefined;
    if (src) {
      if (added) {
        try {
          src.setData(data);
        } catch {
          /* style swapped mid-build */
        }
      }
    } else {
      map.addSource(ROAD_ZONE_SRC, { type: 'geojson', data });
      // v753: light fill (overlaps don't blob) + crisp thin edge per corridor.
      map.addLayer({
        id: ROAD_ZONE_FILL,
        type: 'fill',
        source: ROAD_ZONE_SRC,
        minzoom: 13,
        paint: {
          'fill-color': '#3D75F4',
          'fill-opacity': 0.1,
          'fill-emissive-strength': 0.6,
        },
      });
      map.addLayer({
        id: ROAD_ZONE_LINE,
        type: 'line',
        source: ROAD_ZONE_SRC,
        minzoom: 13,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#7EA8FF',
          'line-width': ['interpolate', ['linear'], ['zoom'], 13, 0.6, 16, 1.4],
          'line-opacity': 0.55,
          'line-emissive-strength': 1.0,
        },
      });
    }
  }

  private onRoadsClick(e: mapboxgl.MapMouseEvent): void {
    const map = this.map;
    if (!map) return;
    if (!map.getLayer(ROAD_ZONE_FILL)) {
      // zones not built yet — build now, ignore this click (legacy parity)
      try {
        this.buildRoadZones();
      } catch {
        /* not ready */
      }
      this.flashHint('Loading road zones — try again in a moment');
      return;
    }
    let hit: Feature[] = [];
    try {
      hit = map.queryRenderedFeatures(e.point, { layers: [ROAD_ZONE_FILL] });
    } catch {
      hit = [];
    }
    if (!hit.length) {
      this.flashHint('Click on a highlighted road area to place the camera');
      return;
    }
    const rId = hit[0].properties ? hit[0].properties['rId'] : null;
    this.placeRoadCameraAt(
      e.lngLat.lng,
      e.lngLat.lat,
      rId != null ? String(rId) : null
    );
  }

  private placeRoadCameraAt(
    lng: number,
    lat: number,
    rId: string | null
  ): void {
    this.placed = { rId, lng: +lng.toFixed(6), lat: +lat.toFixed(6) };
    this.cone = { rotation: 0, fov: 90, range: 12 }; // drawer seed values (legacy v762)
    this.showRoadMarker(lng, lat);
    this.drawCone();
    this.opts.onRoadPlaced({ rId, lng, lat });
  }

  // v745: pin identical to the Home camera badge — glass disc (shadow + dark
  // backing + blue tint 0.22 + white frost 0.10 + thin white stroke 0.28)
  // with the camera glyph, plus a thin vertical stem down to the ground point.
  private showRoadMarker(lng: number, lat: number): void {
    const map = this.map;
    if (!map) return;
    if (this.marker) {
      try {
        this.marker.remove();
      } catch {
        /* already gone */
      }
      this.marker = null;
    }
    const color = '#2563EB';
    const el = document.createElement('div');
    el.style.cssText =
      'width:40px;height:70px;cursor:grab;filter:drop-shadow(0 3px 6px rgba(0,0,0,0.4));';
    el.innerHTML =
      '<svg width="40" height="70" viewBox="0 0 80 140" xmlns="http://www.w3.org/2000/svg">' +
      // thin vertical stem from disc centre down to the ground anchor
      '<line x1="40" y1="40" x2="40" y2="134" stroke="white" stroke-opacity="0.55" stroke-width="2"/>' +
      '<circle cx="40" cy="134" r="3" fill="white" fill-opacity="0.7"/>' +
      // soft drop shadow under the badge
      '<circle cx="40" cy="43" r="32" fill="rgba(0,0,0,0.28)"/>' +
      // solid dark backing so the glass tint reads over the map
      '<circle cx="40" cy="40" r="32" fill="#0A0E18" opacity="0.55"/>' +
      // exact Home-badge stack
      '<circle cx="40" cy="40" r="32" fill="' +
      color +
      '" opacity="0.22"/>' +
      '<circle cx="40" cy="40" r="32" fill="white" fill-opacity="0.10"/>' +
      '<circle cx="40" cy="40" r="32" fill="none" stroke="white" stroke-opacity="0.28" stroke-width="1.2"/>' +
      // camera glyph
      '<svg x="26" y="26" width="28" height="28" viewBox="4 4 12 12">' +
      '<path d="' +
      ACAM_CAM_GLYPH +
      '" fill="white"/>' +
      '</svg></svg>';
    // anchor at the stem tip (bottom-centre) so the point sits on the road
    this.marker = new mapboxgl.Marker({
      element: el,
      draggable: true,
      anchor: 'bottom',
    })
      .setLngLat([lng, lat])
      .addTo(map);
    this.marker.on('dragend', () => {
      const m = this.marker,
        p = this.placed;
      if (!m || !p) return;
      const ll = m.getLngLat();
      let hit: Feature[] = [];
      try {
        hit = map.queryRenderedFeatures(map.project(ll), {
          layers: [ROAD_ZONE_FILL],
        });
      } catch {
        hit = [];
      }
      if (!hit.length) {
        this.flashHint('Keep the camera on a road area');
        m.setLngLat([p.lng, p.lat]);
        return;
      }
      p.lng = +ll.lng.toFixed(6);
      p.lat = +ll.lat.toFixed(6);
      const rId = hit[0].properties ? hit[0].properties['rId'] : null;
      p.rId = rId != null ? String(rId) : p.rId;
      this.drawCone();
      this.opts.onRoadMoved({ rId: p.rId, lng: p.lng, lat: p.lat });
    });
  }

  /* ── coverage cone ── */

  updateCone(rotation: number, fov: number, range: number): void {
    this.cone = {
      rotation: +rotation || 0,
      fov: +fov || 90,
      range: +range || 12,
    };
    this.drawCone();
  }

  private coneData(): FeatureCollection {
    const p = this.placed;
    if (!p) return EMPTY_FC;
    const { rotation, fov, range } = this.cone;
    const mPerLat = 111320;
    const mPerLng = 111320 * Math.cos((p.lat * Math.PI) / 180) || 1;
    const f = Math.max(1, fov);
    const r = Math.max(1, range);
    const steps = 24;
    const ring: [number, number][] = [[p.lng, p.lat]];
    const start = rotation - f / 2;
    for (let i = 0; i <= steps; i++) {
      // compass angle: degrees clockwise from north (the plan-editor convention)
      const a = ((start + (f * i) / steps) * Math.PI) / 180;
      ring.push([
        p.lng + (r * Math.sin(a)) / mPerLng,
        p.lat + (r * Math.cos(a)) / mPerLat,
      ]);
    }
    ring.push([p.lng, p.lat]);
    return {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: { type: 'Polygon', coordinates: [ring] },
        },
      ],
    };
  }

  private drawCone(): void {
    const map = this.map;
    if (!map || !map.isStyleLoaded()) return;
    const data = this.coneData();
    const src = map.getSource(ROAD_CONE_SRC) as
      | mapboxgl.GeoJSONSource
      | undefined;
    if (src) {
      try {
        src.setData(data);
      } catch {
        /* style swapped */
      }
      return;
    }
    map.addSource(ROAD_CONE_SRC, { type: 'geojson', data });
    map.addLayer({
      id: ROAD_CONE_FILL,
      type: 'fill',
      source: ROAD_CONE_SRC,
      paint: {
        'fill-color': '#FFD60A',
        'fill-opacity': 0.2,
        'fill-emissive-strength': 1.0,
      },
    });
    map.addLayer({
      id: ROAD_CONE_LINE,
      type: 'line',
      source: ROAD_CONE_SRC,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': '#FFD60A',
        'line-width': 1.2,
        'line-opacity': 0.55,
        'line-emissive-strength': 1.0,
      },
    });
  }

  /* ── hint toast (legacy _flashRoadHint — styles live in the scss port) ── */

  flashHint(msg: string): void {
    if (!this.hintEl) {
      const el = document.createElement('div');
      el.className = 'acam-road-hint';
      this.host.appendChild(el);
      this.hintEl = el;
    }
    this.hintEl.textContent = msg;
    this.hintEl.style.opacity = '1';
    if (this.hintTimer) clearTimeout(this.hintTimer);
    this.hintTimer = setTimeout(() => {
      if (this.hintEl) this.hintEl.style.opacity = '0';
    }, 1800);
  }

  /* ── teardown ── */

  clearPlacement(): void {
    this.placed = null;
    if (this.marker) {
      try {
        this.marker.remove();
      } catch {
        /* already gone */
      }
      this.marker = null;
    }
    const map = this.map;
    const src =
      map &&
      (map.getSource(ROAD_CONE_SRC) as mapboxgl.GeoJSONSource | undefined);
    if (src) {
      try {
        src.setData(EMPTY_FC);
      } catch {
        /* style swapped */
      }
    }
  }

  destroy(): void {
    this.destroyed = true;
    if (this.fitTimer) clearTimeout(this.fitTimer);
    if (this.hintTimer) clearTimeout(this.hintTimer);
    if (this.marker) {
      try {
        this.marker.remove();
      } catch {
        /* already gone */
      }
      this.marker = null;
    }
    if (this.hintEl) {
      this.hintEl.remove();
      this.hintEl = null;
    }
    this.zoneCache = new Map(); // v743: reset accumulation for the next session
    this.placed = null;
    if (this.map) {
      try {
        this.map.remove();
      } catch {
        /* container already detached */
      }
      this.map = null;
    }
  }
}
