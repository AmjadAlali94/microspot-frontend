// libs/micropolis/src/lib/modules/dashboard/core/dash-backdrop.controller.ts
// The dashboard's live map backdrop. In the legacy app the dashboard was a
// transparent overlay ABOVE the home map (map.html #dashboard hash view) —
// the frosted-glass panels blur real map pixels and flyTo targets land in
// the visible slice right of the table drawer (dashboard.js
// _updateDashMapPadding). The dashboard is its own standalone app now
// (Amjad 2026-07-13), so it owns a plain Mapbox instance with the same
// start pose as the home map (map-shell.controller: CENTER/10.5/35/-18).
// Framework-free imperative controller (wizard pick-map pattern).
import mapboxgl from 'mapbox-gl';
import buffer from '@turf/buffer';
import {
  polygon as turfPolygon,
  multiPolygon as turfMultiPolygon,
} from '@turf/helpers';
import { BuildingModelDoc } from '../../shared-module/models/geo.model';
import {
  buildingIdentity,
  groupBySourceIdentity,
  modelHeight,
} from '../../map/core/building-query';
import { DASH_CATS } from './dash-cats';

const CENTER: [number, number] = [55.2744, 25.1972];

const EMPTY_FC: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [],
};

/** the model document type lives in the shared models now (DB-driven yellow
 *  in BOTH apps — Amjad 2026-07-16: "wire it from the database"); re-exported
 *  so existing dashboard imports keep working. */
export type { BuildingModelDoc };

export class DashBackdropController {
  private map: mapboxgl.Map | null = null;

  /** raw map handle — the 3D viewer's footprint query needs direct
   *  queryRenderedFeatures access (legacy mountMapForQuery equivalent). */
  get mapInstance(): mapboxgl.Map | null {
    return this.map;
  }

  init(host: HTMLElement, token: string, styleUrl: string): void {
    mapboxgl.accessToken = token;
    this.map = new mapboxgl.Map({
      container: host,
      style: styleUrl,
      center: CENTER,
      zoom: 10.5,
      pitch: 35,
      bearing: -18,
      attributionControl: false,
    });
  }

  /** legacy selectRecordOnMap → clickBuildingRow flyTo */
  flyTo(
    lng: number,
    lat: number,
    zoom = 15.5,
    opts?: { pitch?: number }
  ): void {
    try {
      this.map?.flyTo({
        center: [lng, lat],
        zoom,
        ...(opts?.pitch != null ? { pitch: opts.pitch } : {}),
        duration: 1100,
      });
    } catch {
      /* map torn down */
    }
  }

  /** the drawer padding as last set — fitToFeatures merges against THIS
   *  (reading getPadding() after a fit would compound the 80px margin). */
  private lastPadding = { top: 0, bottom: 0, left: 0, right: 0 };

  /** legacy _updateDashMapPadding: keep flyTo targets right of the drawer. */
  setPadding(p: {
    top: number;
    bottom: number;
    left: number;
    right: number;
  }): void {
    this.lastPadding = p;
    try {
      this.map?.setPadding(p);
    } catch {
      /* map torn down */
    }
  }

  resize(): void {
    try {
      this.map?.resize();
    } catch {
      /* map torn down */
    }
  }

  // ── 3D-building hover/select (buildings-3d.js port — same recipe as the
  //    home map's map-shell.controller). The basemap is a Standard import
  //    with no composite source, so footprints come from a streets-v8
  //    overlay. The transparent extrusion layer turns yellow through the
  //    {hover|selected} feature-states; interaction is active only while a
  //    picker is registered (the Buildings table registers on init —
  //    legacy rule: each tab interacts only with its own kind). ──
  private readonly BLD_SRC = 'dash-streets-overlay';
  private readonly BLD_LAYER = 'building';
  /** legacy stroke envelope (buildings-3d.js layer 2): hovered/selected
   *  footprints buffered by STROKE_METERS=3 into a halo bigger than the
   *  building, so the highlight reads clearly around the footprint. */
  private readonly HL_SRC = 'dash-building-highlight';
  private hlHover: GeoJSON.Feature[] | null = null;
  private hlSelected: GeoJSON.Feature[] | null = null;
  private bldSelected = new Set<string | number>();
  private bldHovered = new Set<string | number>();
  private bldHoverTimer: ReturnType<typeof setTimeout> | null = null;
  private bldLastHover: string | number | null = null;
  private bldWired = false;
  private bldPick:
    | ((lng: number, lat: number, osmId: string | number | null) => void)
    | null = null;
  private bldClear: (() => void) | null = null;
  /** DB-first hover: resolves the stored model near a point (dash-table
   *  provides it — record lookup + cached fetch). */
  private bldResolveModel:
    | ((lng: number, lat: number) => Promise<BuildingModelDoc | null>)
    | null = null;
  private bldHoverLngLat: { lng: number; lat: number } | null = null;

  /** the Buildings table registers its map-pick handlers here; null = off. */
  setBuildingHandlers(
    h: {
      /** osmId = the SOURCE id of the building under the cursor. The table
       *  resolves its row by that id; lng/lat only remain for the fallback
       *  when a feature carries no id at all (Amjad 2026-07-17). */
      onPick: (lng: number, lat: number, osmId: string | number | null) => void;
      onClear: () => void;
      /** stored-model lookup near a point — the DB wins over tiles */
      resolveModel?: (
        lng: number,
        lat: number
      ) => Promise<BuildingModelDoc | null>;
    } | null
  ): void {
    this.bldPick = h?.onPick ?? null;
    this.bldClear = h?.onClear ?? null;
    this.bldResolveModel = h?.resolveModel ?? null;
    const map = this.map;
    if (!map) return;
    if (h) {
      const ensure = () => this.ensureBuildingLayers();
      if (!ensure()) map.once('idle', ensure);
    } else {
      this.clearBldHover();
      this.clearBuildingSelection();
      this.bldLastHover = null;
      try {
        map.getCanvas().style.cursor = '';
      } catch {
        /* map torn down */
      }
    }
  }

  /** select the footprint at a record's coordinates once the flyTo settles
   *  (legacy clickBuildingRow — table row → yellow footprint). onDone gets
   *  the selection's model document (null when no footprint was found) so
   *  callers can persist it. */
  selectBuildingAt(
    lng: number,
    lat: number,
    onDone?: (model: BuildingModelDoc | null) => void
  ): void {
    const map = this.map;
    if (!map) {
      onDone?.(null);
      return;
    }
    map.once('idle', () => {
      try {
        const f = this.queryBuildingAt(map.project([lng, lat]));
        if (f) this.selectBuildingFeature(f);
        onDone?.(f ? this.getSelectionModel() : null);
      } catch {
        onDone?.(null);
      }
    });
  }

  /** the current selection as a model document — the yellow halo envelope
   *  (footprint parts +3 m per side) with the extrusion heights. */
  getSelectionModel(): BuildingModelDoc | null {
    if (!this.hlSelected || !this.hlSelected.length) return null;
    let top = 0;
    let base = Infinity;
    for (const f of this.hlSelected) {
      const p = f.properties as {
        topHeight?: number;
        baseHeight?: number;
      } | null;
      top = Math.max(top, p?.topHeight || 0);
      base = Math.min(base, p?.baseHeight || 0);
    }
    return {
      geometry: {
        type: 'FeatureCollection',
        features: JSON.parse(JSON.stringify(this.hlSelected)),
      },
      topHeight: top,
      baseHeight: base === Infinity ? 0 : base,
    };
  }

  /** render a stored DB model as the selected yellow — the DB wins over the
   *  tile-derived envelope (Amjad 2026-07-16: "wire it from the database"). */
  applyStoredModel(model: BuildingModelDoc): void {
    this.hlSelected = this.normalizeModelFeatures(model, 'selected');
    this.updateHighlightSource();
  }

  /** a DB model doc → halo features (state + per-part height fallbacks). */
  private normalizeModelFeatures(
    model: BuildingModelDoc,
    state: 'selected' | 'hover'
  ): GeoJSON.Feature[] | null {
    const feats = (model.geometry?.features || []).map((f) => {
      const p = (f.properties || {}) as {
        topHeight?: number;
        baseHeight?: number;
      };
      return {
        ...f,
        properties: {
          state,
          topHeight: p.topHeight ?? model.topHeight ?? 0,
          baseHeight: p.baseHeight ?? model.baseHeight ?? 0,
        },
      } as GeoJSON.Feature;
    });
    return feats.length ? feats : null;
  }

  clearBuildingSelection(): void {
    this.bldSelected.forEach((id) => this.setBldState(id, 'selected', false));
    this.bldSelected.clear();
    this.hlSelected = null;
    this.updateHighlightSource();
  }

  private ensureBuildingLayers(): boolean {
    const map = this.map;
    if (!map || !map.isStyleLoaded()) return false;
    if (!map.getSource(this.BLD_SRC)) {
      try {
        map.addSource(this.BLD_SRC, {
          type: 'vector',
          url: 'mapbox://mapbox.mapbox-streets-v8',
        });
      } catch {
        return false;
      }
    }
    if (!map.getLayer('3d-buildings')) {
      try {
        map.addLayer({
          id: '3d-buildings',
          source: this.BLD_SRC,
          'source-layer': this.BLD_LAYER,
          filter: ['==', 'extrude', 'true'],
          type: 'fill-extrusion',
          minzoom: 14,
          paint: {
            'fill-extrusion-color': [
              'case',
              ['boolean', ['feature-state', 'selected'], false],
              '#FFE000',
              ['boolean', ['feature-state', 'hover'], false],
              '#FFE000',
              'rgba(0,0,0,0)',
            ],
            'fill-extrusion-height': ['coalesce', ['get', 'height'], 0],
            'fill-extrusion-base': ['coalesce', ['get', 'min_height'], 0],
            'fill-extrusion-opacity': 1.0,
            'fill-extrusion-emissive-strength': 0.55,
            'fill-extrusion-vertical-gradient': false,
          },
        });
        map.moveLayer('3d-buildings');
      } catch {
        return false;
      }
      // NOTE (Amjad 2026-07-16): the Standard basemap's own 3D buildings
      // STAY ON — legacy showed them alongside the yellow highlights. They
      // occlude this fill layer (taller, different data), which is exactly
      // why legacy added layer 2: the 3-metre halo below is the VISIBLE
      // yellow model; this layer is the hit-test + in-place tint.
    }
    // the 3-metre halo source + layer (legacy layer 2 — optional: a failure
    // here must not break the main hover/select layer).
    if (!map.getSource(this.HL_SRC)) {
      try {
        map.addSource(this.HL_SRC, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
      } catch {
        /* halo optional */
      }
    }
    if (map.getSource(this.HL_SRC) && !map.getLayer(this.HL_SRC + '-layer')) {
      try {
        map.addLayer({
          id: this.HL_SRC + '-layer',
          source: this.HL_SRC,
          type: 'fill-extrusion',
          paint: {
            'fill-extrusion-color': [
              'case',
              ['==', ['get', 'state'], 'selected'],
              '#FFE000',
              ['==', ['get', 'state'], 'hover'],
              '#FFE000',
              '#888888',
            ],
            'fill-extrusion-height': ['get', 'topHeight'],
            'fill-extrusion-base': ['get', 'baseHeight'],
            'fill-extrusion-opacity': 1.0,
            'fill-extrusion-vertical-gradient': false,
            'fill-extrusion-emissive-strength': 0.55,
          },
        });
        map.moveLayer(this.HL_SRC + '-layer');
      } catch {
        /* halo optional */
      }
    }
    if (!this.bldWired) this.wireBuildingHover();
    return true;
  }

  private queryBuildingAt(
    point: mapboxgl.PointLike
  ): mapboxgl.MapboxGeoJSONFeature | null {
    const map = this.map;
    if (!map) return null;
    try {
      const f = map.queryRenderedFeatures(point, { layers: ['3d-buildings'] });
      return f[0] || null;
    } catch {
      return null;
    }
  }

  private setBldState(
    id: string | number,
    key: 'selected' | 'hover',
    v: boolean
  ): void {
    try {
      this.map!.setFeatureState(
        { source: this.BLD_SRC, sourceLayer: this.BLD_LAYER, id },
        { [key]: v }
      );
    } catch {
      /* feature not in tile */
    }
  }

  private selectBuildingFeature(f: mapboxgl.MapboxGeoJSONFeature): void {
    this.clearBuildingSelection();
    const group = this.groupBuildings(f);
    for (const g of group)
      if (g.id != null) {
        this.setBldState(g.id, 'selected', true);
        this.bldSelected.add(g.id);
      }
    this.hlSelected = this.buildStrokeFeatures(group, 'selected');
    this.updateHighlightSource();
  }

  private wireBuildingHover(): void {
    const map = this.map;
    if (!map) return;
    this.bldWired = true;

    map.on('click', (e) => {
      if (!this.bldPick) return;
      const clicked = this.queryBuildingAt(e.point);
      if (!clicked || clicked.id == null) {
        // empty space clears the transient selection (legacy behaviour)
        this.clearBuildingSelection();
        this.bldClear?.();
        return;
      }
      this.selectBuildingFeature(clicked);
      this.bldPick(e.lngLat.lng, e.lngLat.lat, buildingIdentity(clicked));
    });

    map.on('mousemove', (e) => {
      if (!this.bldPick) return;
      const hovered = this.queryBuildingAt(e.point);
      if (!hovered) {
        if (this.bldLastHover != null) {
          if (this.bldHoverTimer) clearTimeout(this.bldHoverTimer);
          this.clearBldHover();
          this.bldLastHover = null;
          map.getCanvas().style.cursor = '';
        }
        return;
      }
      map.getCanvas().style.cursor = 'pointer';
      this.bldHoverLngLat = { lng: e.lngLat.lng, lat: e.lngLat.lat };
      if (hovered.id === this.bldLastHover) return;
      this.bldLastHover = hovered.id ?? null;
      if (this.bldHoverTimer) clearTimeout(this.bldHoverTimer);
      this.bldHoverTimer = setTimeout(() => {
        this.clearBldHover();
        const group = this.groupBuildings(hovered);
        for (const g of group)
          if (g.id != null) {
            this.setBldState(g.id, 'hover', true);
            this.bldHovered.add(g.id);
          }
        // legacy hoverFeatures: no hover halo over an already-selected group
        const overlapsSelected = group.some(
          (g) => g.id != null && this.bldSelected.has(g.id)
        );
        this.hlHover = overlapsSelected
          ? null
          : this.buildStrokeFeatures(group, 'hover');
        this.updateHighlightSource();
        // DB-first: swap in the stored model once resolved (if any)
        const rm = this.bldResolveModel;
        const ll = this.bldHoverLngLat;
        const hoverId = this.bldLastHover;
        if (rm && ll && !overlapsSelected) {
          void rm(ll.lng, ll.lat).then((m) => {
            if (!m || this.bldLastHover !== hoverId || !this.hlHover) return;
            this.hlHover = this.normalizeModelFeatures(m, 'hover');
            this.updateHighlightSource();
          });
        }
      }, 50);
    });
  }

  private clearBldHover(): void {
    this.bldHovered.forEach((id) => this.setBldState(id, 'hover', false));
    this.bldHovered.clear();
    this.hlHover = null;
    this.updateHighlightSource();
  }

  /** legacy buildStrokeFeatures — each footprint buffered by 3 metres into
   *  the halo envelope; buffer failure falls back to the raw footprint. */
  private buildStrokeFeatures(
    feats: mapboxgl.MapboxGeoJSONFeature[],
    state: 'selected' | 'hover'
  ): GeoJSON.Feature[] | null {
    const out: GeoJSON.Feature[] = [];
    for (const f of feats) {
      const poly = this.toTurf(f);
      if (!poly) continue;
      let buffered: GeoJSON.Feature | undefined;
      try {
        // halo grows 2 m past the footprint on every side (Amjad 2026-07-17,
        // was 3 m) so the yellow reads clearly without swallowing neighbours
        buffered = buffer(
          poly as GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon>,
          2,
          { units: 'meters' }
        ) as GeoJSON.Feature | undefined;
      } catch {
        /* buffer threw — raw footprint below */
      }
      if (!buffered) buffered = poly;
      buffered.properties = {
        state,
        topHeight: modelHeight(f.properties?.['height']),
        baseHeight: (f.properties?.['min_height'] as number) || 0,
      };
      out.push(buffered);
    }
    return out.length ? out : null;
  }

  private updateHighlightSource(): void {
    const src = this.map?.getSource(this.HL_SRC) as
      | mapboxgl.GeoJSONSource
      | undefined;
    if (!src) return;
    const features: GeoJSON.Feature[] = [];
    if (this.hlHover) features.push(...this.hlHover);
    if (this.hlSelected) features.push(...this.hlSelected);
    try {
      src.setData({ type: 'FeatureCollection', features });
    } catch {
      /* map torn down */
    }
  }

  /** the clicked building's OWN pieces, by source identity — the shared
   *  rule (Amjad 2026-07-17: proximity fused touching neighbours). */
  private groupBuildings(
    clicked: mapboxgl.MapboxGeoJSONFeature
  ): mapboxgl.MapboxGeoJSONFeature[] {
    const map = this.map;
    if (!map) return [clicked];
    let raw: mapboxgl.MapboxGeoJSONFeature[] = [];
    try {
      raw = map.querySourceFeatures(this.BLD_SRC, {
        sourceLayer: this.BLD_LAYER,
        filter: ['==', 'extrude', 'true'],
      });
    } catch {
      raw = [];
    }
    if (!raw.length) return [clicked];
    return groupBySourceIdentity(clicked, raw);
  }

  // ── roads ↔ table interactivity (legacy dashboard.js interactive-roads +
  //    map-main.js selected-road, paints verbatim). The overlay carries the
  //    table's CURRENT PAGE geometries; interaction is active only while
  //    the roads screen has handlers registered. ──
  private roadWired = false;
  private roadPick: ((rId: string) => void) | null = null;
  private roadClear: (() => void) | null = null;
  private roadShift: ((rId: string) => void) | null = null;
  private roadHovId: string | number | null = null;

  setRoadHandlers(
    h: {
      onPick: (rId: string) => void;
      onClear?: () => void;
      onShiftToggle?: (rId: string) => void;
    } | null
  ): void {
    this.roadPick = h?.onPick ?? null;
    this.roadClear = h?.onClear ?? null;
    this.roadShift = h?.onShiftToggle ?? null;
    const map = this.map;
    if (!map) return;
    if (h) {
      if (!this.ensureRoadLayers())
        map.once('idle', () => this.ensureRoadLayers());
    } else {
      this.setSrcData('dash-interactive-roads', []);
      this.setSrcData('dash-selected-road', []);
      try {
        map.getCanvas().style.cursor = '';
      } catch {
        /* map torn down */
      }
    }
  }

  /** the current table page's road geometries (legacy updateInteractiveRoads). */
  setInteractiveRoads(features: GeoJSON.Feature[]): void {
    // only the FIRST call needs a ready style (layer creation) — once the
    // source exists, setData goes straight through (idle can stall)
    if (
      !this.map?.getSource('dash-interactive-roads') &&
      !this.ensureRoadLayers()
    ) {
      this.map?.once('idle', () => this.setInteractiveRoads(features));
      return;
    }
    this.setSrcData('dash-interactive-roads', features);
    try {
      this.map!.moveLayer('dash-selected-road-fill');
    } catch {
      /* ordering best-effort */
    }
  }

  /** legacy clickRoadRow: paint the road yellow (+ fit the camera). */
  selectRoad(features: GeoJSON.Feature[], fit: boolean): void {
    if (
      !this.map?.getSource('dash-selected-road') &&
      !this.ensureRoadLayers()
    ) {
      this.map?.once('idle', () => this.selectRoad(features, fit));
      return;
    }
    this.setSrcData('dash-selected-road', features);
    try {
      this.map!.moveLayer('dash-selected-road-fill');
    } catch {
      /* ordering best-effort */
    }
    if (fit) this.fitToFeatures(features);
  }

  clearRoadSelection(): void {
    this.setSrcData('dash-selected-road', []);
  }

  private ensureRoadLayers(): boolean {
    const map = this.map;
    if (!map || !map.isStyleLoaded()) return false;
    if (!map.getSource('dash-interactive-roads')) {
      try {
        map.addSource('dash-interactive-roads', {
          type: 'geojson',
          data: EMPTY_FC,
          promoteId: 'rId',
        });
        map.addLayer({
          id: 'dash-interactive-roads-fill',
          type: 'line',
          source: 'dash-interactive-roads',
          minzoom: 11,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#F59E0B',
            'line-opacity': [
              'case',
              ['boolean', ['feature-state', 'hover'], false],
              0.95,
              0.55,
            ],
            'line-emissive-strength': 1.0,
            'line-width': [
              'interpolate',
              ['linear'],
              ['zoom'],
              11,
              ['*', ['-', 16, ['min', ['get', 'hw'], 13]], 0.4],
              16,
              ['*', ['-', 16, ['min', ['get', 'hw'], 13]], 0.9],
              19,
              ['*', ['-', 16, ['min', ['get', 'hw'], 13]], 1.7],
            ],
          },
        });
      } catch {
        return false;
      }
    }
    if (!map.getSource('dash-selected-road')) {
      try {
        map.addSource('dash-selected-road', {
          type: 'geojson',
          data: EMPTY_FC,
        });
        map.addLayer({
          id: 'dash-selected-road-fill',
          type: 'line',
          source: 'dash-selected-road',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#FFD60A',
            'line-emissive-strength': 2,
            'line-width': [
              'interpolate',
              ['linear'],
              ['zoom'],
              11,
              ['*', ['-', 16, ['min', ['get', 'hw'], 13]], 0.45],
              16,
              ['*', ['-', 16, ['min', ['get', 'hw'], 13]], 1.1],
              19,
              ['*', ['-', 16, ['min', ['get', 'hw'], 13]], 2.0],
            ],
          },
        });
      } catch {
        /* selected layer optional */
      }
    }
    if (!this.roadWired) this.wireRoadEvents();
    return true;
  }

  private wireRoadEvents(): void {
    const map = this.map;
    if (!map) return;
    this.roadWired = true;
    // general click, roads tab only. Shift toggles the road near the cursor
    // in/out of the merge selection with no camera move (legacy v734, ±7px
    // box); a plain click on empty space clears the selection (legacy v736).
    map.on('click', (e) => {
      if (!this.roadPick) return;
      if (e.originalEvent?.shiftKey) {
        const R = 7;
        let hits: mapboxgl.MapboxGeoJSONFeature[] = [];
        try {
          hits = map.queryRenderedFeatures(
            [
              [e.point.x - R, e.point.y - R],
              [e.point.x + R, e.point.y + R],
            ],
            { layers: ['dash-interactive-roads-fill'] }
          );
        } catch {
          /* layer not ready */
        }
        const rId = hits[0]?.properties?.['rId'];
        if (rId != null) this.roadShift?.(String(rId));
        return;
      }
      let hit: mapboxgl.MapboxGeoJSONFeature[] = [];
      try {
        hit = map.queryRenderedFeatures(e.point, {
          layers: ['dash-interactive-roads-fill'],
        });
      } catch {
        /* layer not ready */
      }
      if (hit.length) return; // the layer-delegated handler owns this click
      this.clearRoadSelection();
      this.roadClear?.();
    });
    map.on('click', 'dash-interactive-roads-fill', (e) => {
      if (!this.roadPick) return;
      // Shift is reserved for multi-select (legacy v735) — no fly/highlight
      if (e.originalEvent?.shiftKey) return;
      const rId = e.features?.[0]?.properties?.['rId'];
      if (rId == null) return;
      this.roadPick(String(rId));
    });
    map.on('mousemove', 'dash-interactive-roads-fill', (e) => {
      if (!this.roadPick) return;
      const f = e.features?.[0];
      if (!f) return;
      const id = f.id as string | number | undefined;
      if (id == null || this.roadHovId === id) return;
      if (this.roadHovId != null)
        this.setHoverState('dash-interactive-roads', this.roadHovId, false);
      this.roadHovId = id;
      this.setHoverState('dash-interactive-roads', id, true);
      map.getCanvas().style.cursor = 'pointer';
    });
    map.on('mouseleave', 'dash-interactive-roads-fill', () => {
      if (this.roadHovId != null) {
        this.setHoverState('dash-interactive-roads', this.roadHovId, false);
        this.roadHovId = null;
      }
      try {
        map.getCanvas().style.cursor = '';
      } catch {
        /* map torn down */
      }
    });
  }

  // ── outdoor ↔ table interactivity (legacy interactive-outdoor +
  //    selected-outdoor, per-category colours from DASH_CATS). ──
  private outdoorWired = false;
  private outdoorPick: ((oId: string) => void) | null = null;
  private outdoorClear: (() => void) | null = null;
  private odHovId: string | number | null = null;

  setOutdoorHandlers(
    h: { onPick: (oId: string) => void; onClear?: () => void } | null
  ): void {
    this.outdoorPick = h?.onPick ?? null;
    this.outdoorClear = h?.onClear ?? null;
    const map = this.map;
    if (!map) return;
    if (h) {
      if (!this.ensureOutdoorLayers())
        map.once('idle', () => this.ensureOutdoorLayers());
    } else {
      this.setSrcData('dash-interactive-outdoor', []);
      this.setSrcData('dash-selected-outdoor', []);
      try {
        map.getCanvas().style.cursor = '';
      } catch {
        /* map torn down */
      }
    }
  }

  setInteractiveOutdoor(features: GeoJSON.Feature[]): void {
    if (
      !this.map?.getSource('dash-interactive-outdoor') &&
      !this.ensureOutdoorLayers()
    ) {
      this.map?.once('idle', () => this.setInteractiveOutdoor(features));
      return;
    }
    this.setSrcData('dash-interactive-outdoor', features);
    try {
      this.map!.moveLayer('dash-selected-outdoor-fill');
      this.map!.moveLayer('dash-selected-outdoor-outline');
    } catch {
      /* ordering best-effort */
    }
  }

  /** legacy clickOutdoorRow: paint the polygons in the cat colour (+ fit). */
  selectOutdoor(features: GeoJSON.Feature[], fit: boolean): void {
    if (
      !this.map?.getSource('dash-selected-outdoor') &&
      !this.ensureOutdoorLayers()
    ) {
      this.map?.once('idle', () => this.selectOutdoor(features, fit));
      return;
    }
    this.setSrcData('dash-selected-outdoor', features);
    try {
      this.map!.moveLayer('dash-selected-outdoor-fill');
      this.map!.moveLayer('dash-selected-outdoor-outline');
    } catch {
      /* ordering best-effort */
    }
    if (fit) this.fitToFeatures(features);
  }

  clearOutdoorSelection(): void {
    this.setSrcData('dash-selected-outdoor', []);
  }

  /** per-category colour match expression — colours from DASH_CATS (the
   *  design-system layer palette), legacy fallback grey. */
  private outdoorColorExpr(): unknown[] {
    const expr: unknown[] = ['match', ['get', 'catIdx']];
    for (const c of DASH_CATS)
      if (c.catIdx != null) expr.push(c.catIdx, c.color);
    expr.push('#94A3B8');
    return expr;
  }

  private ensureOutdoorLayers(): boolean {
    const map = this.map;
    if (!map || !map.isStyleLoaded()) return false;
    const colorExpr = this.outdoorColorExpr() as never;
    if (!map.getSource('dash-interactive-outdoor')) {
      try {
        map.addSource('dash-interactive-outdoor', {
          type: 'geojson',
          data: EMPTY_FC,
          promoteId: 'oId',
        });
        map.addLayer({
          id: 'dash-interactive-outdoor-fill',
          type: 'fill',
          source: 'dash-interactive-outdoor',
          minzoom: 11,
          paint: {
            'fill-color': colorExpr,
            'fill-opacity': [
              'case',
              ['boolean', ['feature-state', 'hover'], false],
              0.55,
              0.25,
            ],
            'fill-emissive-strength': 0.9,
          },
        });
        map.addLayer({
          id: 'dash-interactive-outdoor-outline',
          type: 'line',
          source: 'dash-interactive-outdoor',
          minzoom: 13,
          paint: {
            'line-color': colorExpr,
            'line-width': 1.2,
            'line-opacity': 0.55,
            'line-emissive-strength': 1.0,
          },
        });
      } catch {
        return false;
      }
    }
    if (!map.getSource('dash-selected-outdoor')) {
      try {
        map.addSource('dash-selected-outdoor', {
          type: 'geojson',
          data: EMPTY_FC,
        });
        map.addLayer({
          id: 'dash-selected-outdoor-fill',
          type: 'fill',
          source: 'dash-selected-outdoor',
          paint: {
            'fill-color': colorExpr,
            'fill-opacity': 0.55,
            'fill-emissive-strength': 1.4,
          },
        });
        map.addLayer({
          id: 'dash-selected-outdoor-outline',
          type: 'line',
          source: 'dash-selected-outdoor',
          paint: {
            'line-color': colorExpr,
            'line-width': 3,
            'line-emissive-strength': 2,
          },
        });
      } catch {
        /* selected layers optional */
      }
    }
    if (!this.outdoorWired) this.wireOutdoorEvents();
    return true;
  }

  private wireOutdoorEvents(): void {
    const map = this.map;
    if (!map) return;
    this.outdoorWired = true;
    // general click, outdoor tabs only: empty space clears the selection
    // (legacy behaviour, same as buildings/roads)
    map.on('click', (e) => {
      if (!this.outdoorPick) return;
      let hit: mapboxgl.MapboxGeoJSONFeature[] = [];
      try {
        hit = map.queryRenderedFeatures(e.point, {
          layers: ['dash-interactive-outdoor-fill'],
        });
      } catch {
        /* layer not ready */
      }
      if (hit.length) return; // the layer-delegated handler owns this click
      this.clearOutdoorSelection();
      this.outdoorClear?.();
    });
    map.on('click', 'dash-interactive-outdoor-fill', (e) => {
      if (!this.outdoorPick) return;
      const oId = e.features?.[0]?.properties?.['oId'];
      if (oId == null) return;
      this.outdoorPick(String(oId));
    });
    map.on('mousemove', 'dash-interactive-outdoor-fill', (e) => {
      if (!this.outdoorPick) return;
      const f = e.features?.[0];
      if (!f) return;
      const id = f.id as string | number | undefined;
      if (id == null || this.odHovId === id) return;
      if (this.odHovId != null)
        this.setHoverState('dash-interactive-outdoor', this.odHovId, false);
      this.odHovId = id;
      this.setHoverState('dash-interactive-outdoor', id, true);
      map.getCanvas().style.cursor = 'pointer';
    });
    map.on('mouseleave', 'dash-interactive-outdoor-fill', () => {
      if (this.odHovId != null) {
        this.setHoverState('dash-interactive-outdoor', this.odHovId, false);
        this.odHovId = null;
      }
      try {
        map.getCanvas().style.cursor = '';
      } catch {
        /* map torn down */
      }
    });
  }

  // ── shared helpers for the geojson overlays ──
  private setSrcData(srcId: string, features: GeoJSON.Feature[]): void {
    try {
      (
        this.map?.getSource(srcId) as mapboxgl.GeoJSONSource | undefined
      )?.setData({ type: 'FeatureCollection', features });
    } catch {
      /* map torn down */
    }
  }

  private setHoverState(srcId: string, id: string | number, v: boolean): void {
    try {
      this.map!.setFeatureState({ source: srcId, id }, { hover: v });
    } catch {
      /* feature gone */
    }
  }

  /** legacy showSelectedRoadsOnMap camera fit (turf.bbox equivalent). */
  private fitToFeatures(features: GeoJSON.Feature[]): void {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const eat = (c: unknown): void => {
      if (typeof (c as number[])[0] === 'number') {
        const p = c as number[];
        minX = Math.min(minX, p[0]);
        maxX = Math.max(maxX, p[0]);
        minY = Math.min(minY, p[1]);
        maxY = Math.max(maxY, p[1]);
        return;
      }
      for (const x of c as unknown[]) eat(x);
    };
    for (const f of features) eat((f.geometry as GeoJSON.Polygon).coordinates);
    if (!isFinite(minX)) return;
    try {
      // merge the drawer padding (setPadding) with the legacy 80px margin —
      // a bare numeric padding would RESET the drawer offset and centre the
      // target behind the table card.
      const base = this.lastPadding;
      const pad = {
        top: (base.top || 0) + 80,
        bottom: (base.bottom || 0) + 80,
        left: (base.left || 0) + 80,
        right: (base.right || 0) + 80,
      };
      if (maxX - minX > 1e-6 || maxY - minY > 1e-6)
        this.map?.fitBounds(
          [
            [minX, minY],
            [maxX, maxY],
          ],
          { padding: pad, duration: 700, maxZoom: 17, pitch: 30 }
        );
      else this.map?.flyTo({ center: [minX, minY], zoom: 17, duration: 600 });
    } catch {
      /* map torn down */
    }
  }

  private toTurf(
    feature: mapboxgl.MapboxGeoJSONFeature
  ): GeoJSON.Feature | null {
    if (!feature.geometry) return null;
    try {
      if (feature.geometry.type === 'Polygon')
        return turfPolygon(feature.geometry.coordinates) as GeoJSON.Feature;
      if (feature.geometry.type === 'MultiPolygon')
        return turfMultiPolygon(
          feature.geometry.coordinates
        ) as GeoJSON.Feature;
    } catch {
      return null;
    }
    return null;
  }

  // ── area boundary drawing (mirrors the home map's area-boundaries layers,
  //    but the colour is caller-controlled so the Areas tab can recolour it) ──
  private boundaryColor = '#F59E0B';

  /** install the source + layers once the style is ready. */
  private ensureBoundaryLayers(): boolean {
    const map = this.map;
    if (!map || !map.isStyleLoaded()) return false;
    if (map.getSource('area-boundaries')) return true;
    const C = this.boundaryColor;
    map.addSource('area-boundaries', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
    map.addLayer({
      id: 'area-boundary-fill',
      type: 'fill',
      source: 'area-boundaries',
      paint: { 'fill-color': C, 'fill-opacity': 0.08 },
    });
    map.addLayer({
      id: 'area-boundary-glow',
      type: 'line',
      source: 'area-boundaries',
      paint: {
        'line-color': C,
        'line-width': 8,
        'line-blur': 6,
        'line-opacity': 0.5,
        'line-emissive-strength': 1.5,
      },
    });
    map.addLayer({
      id: 'area-boundary-line',
      type: 'line',
      source: 'area-boundaries',
      paint: {
        'line-color': C,
        'line-width': 2.4,
        'line-opacity': 0.95,
        'line-emissive-strength': 2,
      },
    });
    map.addLayer({
      id: 'area-boundary-outline',
      type: 'line',
      source: 'area-boundaries',
      paint: {
        'line-color': '#fff',
        'line-width': 1,
        'line-opacity': 0.85,
        'line-emissive-strength': 3,
      },
    });
    map.addLayer({
      id: 'area-boundary-label',
      type: 'symbol',
      source: 'area-boundaries',
      layout: {
        'text-field': ['get', 'name'],
        'text-font': ['Open Sans Semibold', 'Arial Unicode MS Regular'],
        'text-size': 12,
        'text-max-width': 8,
        'text-allow-overlap': false,
      },
      paint: {
        'text-color': '#fff',
        'text-halo-color': C,
        'text-halo-width': 1.6,
        'text-halo-blur': 0.5,
      },
    });
    return true;
  }

  /** draw the given features in `color`, flying to `center` if provided. */
  drawBoundary(
    features: GeoJSON.Feature[],
    color: string,
    center?: [number, number],
    zoom = 12.5
  ): void {
    const map = this.map;
    if (!map) return;
    this.boundaryColor = color;
    const run = () => {
      if (!this.ensureBoundaryLayers()) return;
      (map.getSource('area-boundaries') as mapboxgl.GeoJSONSource).setData({
        type: 'FeatureCollection',
        features,
      });
      this.applyBoundaryColor(color);
      if (center) map.flyTo({ center, zoom, duration: 1100 });
    };
    if (map.isStyleLoaded()) run();
    else map.once('load', run);
  }

  /** recolour a visible boundary live (edit-colour → immediate map feedback). */
  setBoundaryColor(color: string): void {
    this.boundaryColor = color;
    if (this.map?.isStyleLoaded()) this.applyBoundaryColor(color);
  }

  private applyBoundaryColor(color: string): void {
    const map = this.map;
    if (!map) return;
    try {
      map.setPaintProperty('area-boundary-fill', 'fill-color', color);
      map.setPaintProperty('area-boundary-glow', 'line-color', color);
      map.setPaintProperty('area-boundary-line', 'line-color', color);
      map.setPaintProperty('area-boundary-label', 'text-halo-color', color);
    } catch {
      /* layers not installed yet */
    }
  }

  clearBoundary(): void {
    try {
      (
        this.map?.getSource('area-boundaries') as
          | mapboxgl.GeoJSONSource
          | undefined
      )?.setData({ type: 'FeatureCollection', features: [] });
    } catch {
      /* no source yet */
    }
  }

  destroy(): void {
    try {
      this.map?.remove();
    } catch {
      /* already gone */
    }
    this.map = null;
  }
}
