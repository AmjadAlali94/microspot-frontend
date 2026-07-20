// libs/micropolis/src/lib/modules/map/core/map-shell.controller.ts
// Framework-free controller owning the Mapbox instance + camera network for the
// map screen (robots-controller precedent, deviation #11). Faithful port of the
// sub-run-1a blocks of scripts/map-main.js (+ buildings-3d.js hover/select).
// Reads REAL cameras from the injected store; the demo TREE/generator is NOT
// ported (map DECOMPOSITION D2). init(host, deps)/destroy() lifecycle.
import mapboxgl from 'mapbox-gl';
import buffer from '@turf/buffer';
import { groupBySourceIdentity, modelHeight } from './building-query';
import {
  polygon as turfPolygon,
  multiPolygon as turfMultiPolygon,
} from '@turf/helpers';
import { CameraStoreService } from '../../shared-module/services/camera-store.service';
import { GeoDatasetsService } from '../../shared-module/services/geo-datasets.service';
import {
  BuildingLite,
  BuildingModelDoc,
} from '../../shared-module/models/geo.model';
import { fetchBuildingModel } from '../../shared-module/services/building-model.api';
import { GeoIndexService } from '../services/geo-index.service';
import {
  BADGE_ALT,
  BADGE_COLOR_OFFLINE,
  BADGE_COLOR_ONLINE,
  BADGE_PX,
  OCCLUDED_ALPHA,
  STEM_ALPHA_BOT,
  STEM_ALPHA_TOP,
  STEM_W_BOT,
  STEM_W_TOP,
  buildBadgeImage,
  loadHitIcon,
} from './badge-assets';
import { CAM_GLYPH_PATH } from './badge-assets';

export interface MapShellDeps {
  token: string;
  styleUrl: string;
  cameraStore: CameraStoreService;
  geoDatasets: GeoDatasetsService;
  geoIndex: GeoIndexService;
  /** open the live camera popup above [lng,lat] for a store camera record */
  onCameraOpen: (cam: unknown, lng: number, lat: number) => void;
  /** building badge / 3d-building click (sub-run 2 lands the real panel) */
  onBuildingOpen: (gId: string, lng: number, lat: number) => void;
  /** fired after every completed setupCameraNetwork (initial + style.load
   *  re-runs) — the dummy-fleet layers re-install here (a style wipe drops
   *  custom sources/layers; legacy re-installed on style.load + 400ms). */
  onNetworkReady?: () => void;
}

type GJ = GeoJSON.FeatureCollection;
type Matrix = number[] | Float32Array;
type Quad = [
  [number, number],
  [number, number],
  [number, number],
  [number, number]
];

const CENTER: [number, number] = [55.2744, 25.1972];

export class MapShellController {
  private map: mapboxgl.Map | null = null;
  private host: HTMLElement;
  private deps: MapShellDeps;

  private badgeOnline: HTMLImageElement | null = null;
  private badgeOffline: HTMLImageElement | null = null;
  private stemCanvas: HTMLCanvasElement | null = null;
  private stemRedraw: ((m: Matrix) => void) | null = null;
  private overlayNeedsAnim = false;
  private selectedCamId: number | null = null;
  private coverageRAF: number | null = null;
  private visibleBoundaryId: string | null = null;
  /** legacy _showAllBoundaries — the topbar button reads this for its active state */
  showAllBoundaries = false;
  private buildingMarkers: {
    mk: mapboxgl.Marker;
    tail: HTMLElement | null;
    lng: number;
    lat: number;
  }[] = [];
  private storeSub: { unsubscribe(): void } | null = null;
  private winResize: (() => void) | null = null;
  private gradContainer: HTMLElement | null = null;
  private glowRAF: number | null = null;
  private bldPoll: ReturnType<typeof setInterval> | null = null;
  private gradient: {
    rangeQuad: (c: number[], r: number) => number[][];
    coneQuad: (c: number[], compass: number, r: number) => number[][];
    drawCone: (fov: number, rgb?: string) => void;
  } | null = null;
  private camerasById: Record<number, GeoJSON.Feature> = {};
  private activeBase: GJ = { type: 'FeatureCollection', features: [] };

  constructor(host: HTMLElement, deps: MapShellDeps) {
    this.host = host;
    this.deps = deps;
  }

  // ── lifecycle ────────────────────────────────────────────────────────────
  init(): void {
    mapboxgl.accessToken = this.deps.token;
    const container = this.host.querySelector('.map-canvas') as HTMLElement;
    const map = new mapboxgl.Map({
      container,
      style: this.deps.styleUrl,
      center: CENTER,
      zoom: 10.5,
      pitch: 35,
      bearing: -18,
      antialias: true,
      boxZoom: false,
    });
    this.map = map;

    map.on('style.load', () => {
      void this.setupCameraNetwork();
    });
    map.on('idle', () => {
      if (
        !map.getLayer('clusters') &&
        !(map as unknown as { _retried?: boolean })._retried
      ) {
        (map as unknown as { _retried?: boolean })._retried = true;
        void this.setupCameraNetwork();
      }
      // legacy idle fixups (map-main 74-105): hide road shields once per
      // style, then re-assert the cluster bubbles above any labels.
      const m2 = map as unknown as { _shieldsDone?: boolean };
      if (!m2._shieldsDone) {
        m2._shieldsDone = true;
        this.hideShields();
        ['clusters-glow', 'clusters', 'cluster-count'].forEach((id) => {
          if (map.getLayer(id)) {
            try {
              map.moveLayer(id);
            } catch {
              /* ordering best-effort */
            }
          }
        });
      }
    });
    // building 3d hover/select install (buildings-3d.js port). Events alone
    // are unreliable (legacy v290 note: style events race external code) —
    // keep the legacy 200ms/30s poll as the belt-and-suspenders.
    map.on('style.load', () => this.installBuildingLayers());
    map.on('idle', () => this.installBuildingLayers());
    let attempts = 0;
    this.bldPoll = setInterval(() => {
      attempts++;
      if (map.getLayer('3d-buildings') || attempts >= 150) {
        if (this.bldPoll) clearInterval(this.bldPoll);
        this.bldPoll = null;
        return;
      }
      this.installBuildingLayers();
    }, 200);

    // re-render the camera network whenever the shared store changes
    this.storeSub = this.deps.cameraStore.changed$.subscribe(() => {
      try {
        this.refreshCameras();
      } catch {
        /* map not ready */
      }
    });
  }

  destroy(): void {
    if (this.coverageRAF) cancelAnimationFrame(this.coverageRAF);
    if (this.glowRAF) cancelAnimationFrame(this.glowRAF);
    if (this.bldPoll) clearInterval(this.bldPoll);
    if (this.bldHoverTimer) clearTimeout(this.bldHoverTimer);
    if (this.storeSub) this.storeSub.unsubscribe();
    if (this.winResize) {
      window.removeEventListener('resize', this.winResize);
      this.winResize = null;
    }
    if (this.gradContainer) {
      try {
        this.gradContainer.remove();
      } catch {
        /* gone */
      }
      this.gradContainer = null;
    }
    this.buildingMarkers.forEach((o) => {
      try {
        o.mk.remove();
      } catch {
        /* gone */
      }
    });
    this.buildingMarkers = [];
    if (this.map) {
      try {
        this.map.remove();
      } catch {
        /* already gone */
      }
    }
    this.map = null;
  }

  zoomIn(): void {
    this.map?.zoomIn();
  }
  zoomOut(): void {
    this.map?.zoomOut();
  }

  /** the live mapbox instance (for the popup opener in the smart component) */
  get mapInstance(): mapboxgl.Map | null {
    return this.map;
  }

  flyToPoint(lng: number, lat: number, zoom = 16.2): void {
    this.map?.flyTo({
      center: [lng, lat],
      zoom,
      duration: 1100,
      essential: true,
    });
  }

  /** drawer camera row: fly to the camera then open its live popup above the
   *  pin (dashboard.js flyToCameraAndPlay verbatim: zoom 17.5, 1100ms, popup
   *  on moveend). */
  flyAndOpen(cam: unknown, lng: number, lat: number): void {
    const map = this.map;
    if (!map) return;
    map.flyTo({
      center: [lng, lat],
      zoom: 17.5,
      duration: 1100,
      essential: true,
    });
    map.once('moveend', () => this.deps.onCameraOpen(cam, lng, lat));
  }
  toggleNetwork(on: boolean): void {
    const map = this.map;
    if (!map) return;
    // legacy toggleNetwork (map-main.js:3868-3885) touches ONLY the real
    // network's layers — the dummy fleet stays visible when the network is
    // off (and hiding dm-bld-pt would starve the tower-pill refresh query).
    [
      'clusters-glow',
      'clusters',
      'cluster-count',
      'camera-badges',
      'camera-stems-2d-driver',
    ].forEach((id) => {
      if (map.getLayer(id))
        map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
    });
    if (this.stemCanvas) this.stemCanvas.style.display = on ? '' : 'none';
    // legacy toggleNetwork also force-hides the selection coverage when OFF
    // (building badge markers stay — legacy leaves them, review finding).
    if (!on) this.clearCoverage();
  }

  /** legacy _aggressiveHideShields (map-main 199-261, debug box dropped):
   *  remove/hide the style's road-shield layers, most→least aggressive. */
  private hideShields(): void {
    const map = this.map;
    if (!map) return;
    let style: mapboxgl.StyleSpecification | null = null;
    try {
      style = map.getStyle() || null;
    } catch {
      return;
    }
    if (!style || !Array.isArray(style.layers)) return;
    const shieldRegex =
      /shield|road.?number|route.?marker|highway.?marker|exit.?marker|motorway.?junction/i;
    const targets = style.layers
      .map((l) => l.id || '')
      .filter((id) => shieldRegex.test(id));
    for (const id of targets) {
      try {
        map.removeLayer(id);
        continue;
      } catch {
        /* managed layer — fall through */
      }
      try {
        map.setLayoutProperty(id, 'visibility', 'none');
      } catch {
        /* ignore */
      }
      try {
        map.setPaintProperty(id, 'icon-opacity', 0);
        map.setPaintProperty(id, 'text-opacity', 0);
      } catch {
        /* ignore */
      }
      try {
        map.setFilter(id, ['==', ['get', '__never__'], 'never']);
      } catch {
        /* ignore */
      }
    }
  }

  // ── camera GeoJSON from the REAL store (road cameras only) ─────────────────
  private buildGeoJSON(): GJ {
    const feats: GeoJSON.Feature[] = [];
    let idx = 0;
    for (const c of this.deps.cameraStore.list()) {
      if (
        !c ||
        String(c.kind || '')
          .toLowerCase()
          .indexOf('road') < 0
      )
        continue;
      if (c.lng == null || c.lat == null) continue;
      idx++;
      feats.push({
        type: 'Feature',
        id: idx,
        geometry: { type: 'Point', coordinates: [c.lng, c.lat] },
        properties: {
          offline: 0,
          compass: c.rotation || 0,
          fov: c.fov || 90,
          name: c.name || 'Road camera',
          _storeId: c.id,
          _road: 1,
        },
      });
    }
    return { type: 'FeatureCollection', features: feats };
  }

  private async setupCameraNetwork(): Promise<void> {
    const map = this.map;
    if (!map) return;
    const [, onlineImg, offlineImg] = await Promise.all([
      loadHitIcon(map as unknown as Parameters<typeof loadHitIcon>[0]),
      buildBadgeImage(BADGE_COLOR_ONLINE),
      buildBadgeImage(BADGE_COLOR_OFFLINE),
    ]);
    this.badgeOnline = onlineImg;
    this.badgeOffline = offlineImg;
    this.registerBadgeIcon('badge-online', onlineImg);
    this.registerBadgeIcon('badge-offline', offlineImg);

    const geojson = this.buildGeoJSON();
    this.activeBase = geojson;
    this.camerasById = {};
    for (const f of geojson.features)
      if (f.id != null) this.camerasById[f.id as number] = f;

    if (!map.getSource('cameras')) {
      map.addSource('cameras', {
        type: 'geojson',
        data: geojson,
        cluster: true,
        clusterMaxZoom: 16,
        clusterRadius: 55,
        clusterProperties: { offline: ['+', ['get', 'offline']] },
      });
      map.addSource('cameras-selected', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addSource('area-boundaries', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    } else {
      (map.getSource('cameras') as mapboxgl.GeoJSONSource).setData(geojson);
    }

    this.installCoverageSources();
    this.installClusterLayers();
    this.installBadgeLayers();
    this.installBoundaryLayers();
    this.installRoadLayer();
    this.setupStems2D();
    this.wireClicks();
    this.syncSources();
    this.renderBuildingClusters();
    if (this.deps.onNetworkReady) this.deps.onNetworkReady();

    // idle can be starved by continuous repaint — run the one-shot style
    // fixups on a timer fallback too (same guard flag as the idle path).
    setTimeout(() => {
      const m2 = this.map as unknown as { _shieldsDone?: boolean } | null;
      if (!this.map || !m2 || m2._shieldsDone) return;
      m2._shieldsDone = true;
      this.hideShields();
      ['clusters-glow', 'clusters', 'cluster-count'].forEach((id) => {
        if (this.map && this.map.getLayer(id)) {
          try {
            this.map.moveLayer(id);
          } catch {
            /* ordering best-effort */
          }
        }
      });
    }, 1500);
  }

  private registerBadgeIcon(name: string, src: HTMLImageElement | null): void {
    const map = this.map;
    if (!map || !src) return;
    const off = document.createElement('canvas');
    off.width = 60;
    off.height = 60;
    const ctx = off.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(src, 0, 0, 60, 60);
    const data = ctx.getImageData(0, 0, 60, 60);
    if (map.hasImage(name)) map.removeImage(name);
    map.addImage(name, data as unknown as ImageData, { pixelRatio: 2 });
  }

  refreshCameras(): void {
    const map = this.map;
    if (!map || !map.getSource('cameras')) return;
    const gj = this.buildGeoJSON();
    this.activeBase = gj;
    this.camerasById = {};
    for (const f of gj.features)
      if (f.id != null) this.camerasById[f.id as number] = f;
    this.syncSources();
    this.renderBuildingClusters();
  }

  private syncSources(): void {
    const map = this.map;
    if (!map) return;
    const base = this.activeBase.features;
    const sel = this.selectedCamId;
    let clusterFeats = base;
    let selFeat: GeoJSON.Feature | null = null;
    if (sel != null) {
      selFeat = this.camerasById[sel] || null;
      if (selFeat) clusterFeats = base.filter((f) => f.id !== sel);
    }
    (map.getSource('cameras') as mapboxgl.GeoJSONSource)?.setData({
      type: 'FeatureCollection',
      features: clusterFeats,
    });
    (map.getSource('cameras-selected') as mapboxgl.GeoJSONSource)?.setData({
      type: 'FeatureCollection',
      features: selFeat ? [selFeat] : [],
    });
  }

  // ── cluster + badge layers (verbatim recipe) ───────────────────────────────
  private installClusterLayers(): void {
    const map = this.map;
    if (!map || map.getLayer('clusters')) return;
    map.addLayer({
      id: 'clusters-glow',
      type: 'circle',
      source: 'cameras',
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
      id: 'clusters',
      type: 'circle',
      source: 'cameras',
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
      id: 'cluster-count',
      type: 'symbol',
      source: 'cameras',
      filter: ['has', 'point_count'],
      layout: {
        'text-field': ['get', 'point_count_abbreviated'],
        'text-font': ['Open Sans Bold', 'Arial Unicode MS Bold'],
        'text-size': 12,
        'text-allow-overlap': true,
      },
      paint: { 'text-color': '#fff', 'text-emissive-strength': 1 },
    });
  }

  private badgeLayout(): mapboxgl.SymbolLayerSpecification['layout'] {
    return {
      'icon-image': [
        'case',
        ['==', ['get', 'offline'], 1],
        'badge-offline',
        'badge-online',
      ],
      'icon-anchor': 'center',
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
      'icon-size': 1,
    };
  }

  private installBadgeLayers(): void {
    const map = this.map;
    if (!map || map.getLayer('camera-badges')) return;
    map.addLayer({
      id: 'camera-badges-probe',
      type: 'symbol',
      source: 'cameras',
      filter: ['!', ['has', 'point_count']],
      layout: this.badgeLayout(),
      paint: { 'symbol-z-offset': BADGE_ALT, 'icon-occlusion-opacity': 0 },
    });
    map.addLayer({
      id: 'camera-badges-selected-probe',
      type: 'symbol',
      source: 'cameras-selected',
      layout: this.badgeLayout(),
      paint: { 'symbol-z-offset': BADGE_ALT, 'icon-occlusion-opacity': 0 },
    });
    map.addLayer({
      id: 'camera-badges',
      type: 'symbol',
      source: 'cameras',
      filter: ['!', ['has', 'point_count']],
      layout: this.badgeLayout(),
      paint: { 'symbol-z-offset': BADGE_ALT, 'icon-occlusion-opacity': 0.15 },
    });
    map.addLayer({
      id: 'camera-badges-selected',
      type: 'symbol',
      source: 'cameras-selected',
      layout: this.badgeLayout(),
      paint: { 'symbol-z-offset': BADGE_ALT, 'icon-occlusion-opacity': 0.15 },
    });
  }

  // ── coverage gradient (range circle + FOV cone) ────────────────────────────
  private installCoverageSources(): void {
    const map = this.map;
    if (!map || map.getSource('range-gradient')) return;
    const cont = document.createElement('div');
    cont.style.cssText =
      'position:absolute;left:-9999px;top:-9999px;width:0;height:0;overflow:hidden;';
    document.body.appendChild(cont);
    this.gradContainer = cont; // removed in destroy()

    const rangeCanvas = document.createElement('canvas');
    rangeCanvas.width = rangeCanvas.height = 512;
    cont.appendChild(rangeCanvas);
    const rctx = rangeCanvas.getContext('2d')!;
    const g = rctx.createRadialGradient(256, 256, 0, 256, 256, 256);
    g.addColorStop(0, 'rgba(61,117,244,0.95)');
    g.addColorStop(1, 'rgba(61,117,244,0)');
    rctx.fillStyle = g;
    rctx.beginPath();
    rctx.arc(256, 256, 256, 0, Math.PI * 2);
    rctx.fill();

    const coneCanvas = document.createElement('canvas');
    coneCanvas.width = 1024;
    coneCanvas.height = 512;
    cont.appendChild(coneCanvas);
    const cctx = coneCanvas.getContext('2d')!;
    const drawCone = (fovDeg: number, rgb?: string) => {
      cctx.clearRect(0, 0, 1024, 512);
      if (fovDeg <= 0.5) return;
      const col = rgb || '61, 117, 244';
      const grad = cctx.createLinearGradient(512, 512, 512, 0);
      grad.addColorStop(0, 'rgba(' + col + ', 1.0)');
      grad.addColorStop(1, 'rgba(' + col + ', 0)');
      cctx.fillStyle = grad;
      const half = (fovDeg * Math.PI) / 180 / 2;
      cctx.beginPath();
      cctx.moveTo(512, 512);
      cctx.arc(512, 512, 512, -Math.PI / 2 - half, -Math.PI / 2 + half);
      cctx.closePath();
      cctx.fill();
    };
    drawCone(90);

    const rangeQuad = (c: number[], rKm: number) => {
      const dLat = rKm / 111.32;
      const dLng = rKm / (111.32 * Math.cos((c[1] * Math.PI) / 180));
      return [
        [c[0] - dLng, c[1] + dLat],
        [c[0] + dLng, c[1] + dLat],
        [c[0] + dLng, c[1] - dLat],
        [c[0] - dLng, c[1] - dLat],
      ];
    };
    const coneQuad = (c: number[], compassDeg: number, rKm: number) => {
      const cRad = (compassDeg * Math.PI) / 180;
      const kmToLat = 1 / 111.32;
      const kmToLng = 1 / (111.32 * Math.cos((c[1] * Math.PI) / 180));
      const fx = Math.sin(cRad),
        fy = Math.cos(cRad);
      const rx = Math.cos(cRad),
        ry = -Math.sin(cRad);
      const corners = [
        [rKm, -rKm],
        [rKm, rKm],
        [0, rKm],
        [0, -rKm],
      ];
      return corners.map(([fwd, right]) => {
        const kmE = fwd * fx + right * rx,
          kmN = fwd * fy + right * ry;
        return [c[0] + kmE * kmToLng, c[1] + kmN * kmToLat];
      });
    };
    this.gradient = { rangeQuad, coneQuad, drawCone };

    const initQuad = [
      [54.37, 24.47],
      [54.38, 24.47],
      [54.38, 24.46],
      [54.37, 24.46],
    ];
    // 'canvas' source is valid in Mapbox GL JS but absent from the 3.8 TS union.
    map.addSource('range-gradient', {
      type: 'canvas',
      canvas: rangeCanvas,
      coordinates: initQuad,
      animate: true,
    } as unknown as mapboxgl.SourceSpecification);
    map.addSource('cone-gradient', {
      type: 'canvas',
      canvas: coneCanvas,
      coordinates: initQuad,
      animate: true,
    } as unknown as mapboxgl.SourceSpecification);
    map.addLayer({
      id: 'range-gradient-layer',
      type: 'raster',
      source: 'range-gradient',
      layout: { visibility: 'none' },
      paint: {
        'raster-opacity': 1,
        'raster-fade-duration': 0,
        'raster-resampling': 'linear',
      },
    });
    map.addLayer({
      id: 'cone-gradient-layer',
      type: 'raster',
      source: 'cone-gradient',
      layout: { visibility: 'none' },
      paint: {
        'raster-opacity': 1,
        'raster-fade-duration': 0,
        'raster-resampling': 'linear',
        'raster-emissive-strength': 1,
      },
    });
  }

  private triggerReveal(coords: number[], compass: number, fov: number): void {
    const map = this.map;
    if (!map || !this.gradient) return;
    if (this.coverageRAF) cancelAnimationFrame(this.coverageRAF);
    const REVEAL_MS = 720;
    const FULL_RANGE_KM = 0.005;
    const FULL_CONE_KM = 0.02;
    const start = performance.now();
    map.setLayoutProperty('cone-gradient-layer', 'visibility', 'visible');
    const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
    const easeOutBack = (t: number, s = 2.2) => {
      const c = s + 1;
      return 1 + c * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);
    };
    const reveal = (now: number) => {
      const t = Math.min(1, (now - start) / REVEAL_MS);
      const rT = Math.min(1, t / 0.32);
      const rRadius = FULL_RANGE_KM * easeOutBack(rT, 2.4);
      if (rRadius > 0.0001)
        (
          map.getSource('range-gradient') as mapboxgl.CanvasSource
        ).setCoordinates(this.gradient!.rangeQuad(coords, rRadius) as Quad);
      const cT = Math.max(0, Math.min(1, (t - 0.18) / 0.82));
      const cK = easeOutCubic(cT);
      const fovNow = fov * cK;
      const compassNow = compass - fov / 2 + fovNow / 2;
      const radiusNow = FULL_CONE_KM * cK;
      if (radiusNow > 0.0001 && fovNow > 0.5) {
        this.gradient!.drawCone(fovNow);
        (
          map.getSource('cone-gradient') as mapboxgl.CanvasSource
        ).setCoordinates(
          this.gradient!.coneQuad(coords, compassNow, radiusNow) as Quad
        );
      }
      if (t < 1) this.coverageRAF = requestAnimationFrame(reveal);
      else this.coverageRAF = null;
    };
    this.coverageRAF = requestAnimationFrame(reveal);
  }

  private clearCoverage(): void {
    const map = this.map;
    if (!map) return;
    if (this.coverageRAF) {
      cancelAnimationFrame(this.coverageRAF);
      this.coverageRAF = null;
    }
    if (map.getLayer('range-gradient-layer'))
      map.setLayoutProperty('range-gradient-layer', 'visibility', 'none');
    if (map.getLayer('cone-gradient-layer'))
      map.setLayoutProperty('cone-gradient-layer', 'visibility', 'none');
  }

  // ── selection ──────────────────────────────────────────────────────────────
  selectCamera(
    camId: number,
    opts: { fromMap?: boolean; fly?: boolean } = {}
  ): void {
    const map = this.map;
    const feat = this.camerasById[camId];
    if (!map || !feat || feat.geometry.type !== 'Point') return;
    const coords = (feat.geometry.coordinates as number[]).slice();
    const p = feat.properties || {};
    const compass = +(p['compass'] || 0);
    const fov = +(p['fov'] || 90);
    if (opts.fly !== false) {
      const z = map.getZoom();
      map.flyTo({
        center: coords as [number, number],
        zoom: z < 16 ? 17.5 : z,
        duration: opts.fromMap ? 350 : 700,
        essential: true,
      });
    }
    this.triggerReveal(coords, compass, fov);
    this.selectedCamId = camId;
    this.syncSources();
  }

  private deselect(): void {
    if (this.selectedCamId == null) return;
    this.selectedCamId = null;
    this.syncSources();
    this.clearCoverage();
  }

  // ── boundaries + road highlight ────────────────────────────────────────────
  private installBoundaryLayers(): void {
    const map = this.map;
    if (!map || map.getLayer('area-boundary-outline')) return;
    const C = '#F59E0B';
    // per-area draw colour from the DB (feature `color` prop, Amjad
    // 2026-07-16) — legacy amber stays the fallback
    const DYN = ['coalesce', ['get', 'color'], C] as unknown as string;
    map.addLayer({
      id: 'area-boundary-fill',
      type: 'fill',
      source: 'area-boundaries',
      paint: { 'fill-color': DYN, 'fill-opacity': 0.02 },
    });
    map.addLayer({
      id: 'area-boundary-glow-outer',
      type: 'line',
      source: 'area-boundaries',
      paint: {
        'line-color': DYN,
        'line-width': 14,
        'line-blur': 10,
        'line-opacity': 0.35,
        'line-emissive-strength': 1.5,
      },
    });
    map.addLayer({
      id: 'area-boundary-glow-mid',
      type: 'line',
      source: 'area-boundaries',
      paint: {
        'line-color': DYN,
        'line-width': 5,
        'line-blur': 3,
        'line-opacity': 0.65,
        'line-emissive-strength': 2,
      },
    });
    map.addLayer({
      id: 'area-boundary-outline',
      type: 'line',
      source: 'area-boundaries',
      paint: {
        'line-color': '#fff',
        'line-width': 1.2,
        'line-opacity': 1,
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
        'text-size': [
          'interpolate',
          ['linear'],
          ['zoom'],
          11,
          0,
          12,
          10,
          15,
          13,
        ],
        'text-allow-overlap': false,
        'text-max-width': 8,
      },
      paint: {
        'text-color': '#fff',
        'text-halo-color': DYN,
        'text-halo-width': 1.8,
        'text-halo-blur': 0.5,
      },
    });
  }

  /** breathing pulse on the glow layers — legacy animateGlow (map-main 3588-3610),
   *  two out-of-phase sines. Deviation from legacy (documented): the loop runs
   *  ONLY while a boundary is visible — legacy animates forever, which starves
   *  Mapbox 'idle' (continuous repaint) and burns battery for nothing. */
  private startBoundaryGlow(): void {
    if (this.glowRAF != null) return;
    const tick = () => {
      const map = this.map;
      if (!map || (this.visibleBoundaryId == null && !this.showAllBoundaries)) {
        this.glowRAF = null;
        return;
      }
      const t = performance.now() / 1000;
      const pulse1 = (Math.sin(t * 1.8) + 1) / 2;
      const pulse2 = (Math.sin(t * 1.8 + 1.2) + 1) / 2;
      try {
        map.setPaintProperty(
          'area-boundary-glow-outer',
          'line-opacity',
          0.2 + pulse1 * 0.35
        );
        map.setPaintProperty(
          'area-boundary-glow-outer',
          'line-width',
          12 + pulse1 * 6
        );
        map.setPaintProperty(
          'area-boundary-glow-mid',
          'line-opacity',
          0.45 + pulse2 * 0.4
        );
        map.setPaintProperty(
          'area-boundary-glow-mid',
          'line-blur',
          2 + pulse2 * 2
        );
      } catch {
        /* layers mid-rebuild */
      }
      this.glowRAF = requestAnimationFrame(tick);
    };
    this.glowRAF = requestAnimationFrame(tick);
  }

  /** Clear any visible boundary (stage entry closes boundaries/popups). */
  clearBoundary(): void {
    const map = this.map;
    if (!map) return;
    const src = map.getSource('area-boundaries') as mapboxgl.GeoJSONSource;
    if (src) src.setData({ type: 'FeatureCollection', features: [] });
    this.visibleBoundaryId = null;
    this.showAllBoundaries = false;
  }

  /** area_<c> / sector_<id> / grp_<sector>|<base> */
  async toggleBoundary(
    id: string,
    features: GeoJSON.Feature[],
    center?: [number, number],
    zoom = 13.5
  ): Promise<void> {
    const map = this.map;
    if (!map) return;
    const src = map.getSource('area-boundaries') as mapboxgl.GeoJSONSource;
    if (!src) return;
    // legacy toggleAreaBoundary 4705-4710: a single selection exits "show all"
    if (this.showAllBoundaries) this.showAllBoundaries = false;
    if (this.visibleBoundaryId === id) {
      src.setData({ type: 'FeatureCollection', features: [] });
      this.visibleBoundaryId = null;
      return;
    }
    if (!features.length) return;
    src.setData({ type: 'FeatureCollection', features });
    this.visibleBoundaryId = id;
    this.startBoundaryGlow();
    if (center) map.flyTo({ center, zoom, duration: 1200 });
  }

  /** Legacy toggleAllBoundaries (map-main.js 4751-4787): every community
   *  outline at once + the Dubai overview pose; a second press hides them.
   *  The glow call is a documented deviation — legacy pulsed forever, here
   *  the loop only runs while something is visible. */
  toggleAllBoundaries(features: GeoJSON.Feature[]): void {
    const map = this.map;
    if (!map) return;
    const src = map.getSource('area-boundaries') as mapboxgl.GeoJSONSource;
    if (!src) return;
    if (this.showAllBoundaries) {
      src.setData({ type: 'FeatureCollection', features: [] });
      this.showAllBoundaries = false;
      this.visibleBoundaryId = null;
      return;
    }
    this.visibleBoundaryId = null;
    if (!features.length) return;
    src.setData({ type: 'FeatureCollection', features });
    this.showAllBoundaries = true;
    this.startBoundaryGlow();
    map.flyTo({
      center: [55.27, 25.15],
      zoom: 10,
      pitch: 0,
      bearing: 0,
      duration: 1500,
    });
  }

  private installRoadLayer(): void {
    const map = this.map;
    if (!map || map.getSource('selected-road')) return;
    map.addSource('selected-road', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
    map.addLayer({
      id: 'selected-road-fill',
      type: 'line',
      source: 'selected-road',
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
  }

  /** Draw + fly to a road by rId (loads roads dataset lazily). */
  async clickRoad(rId: string, lng: number, lat: number): Promise<void> {
    const map = this.map;
    if (!map) return;
    await this.deps.geoDatasets.loadRoads();
    const geom = this.deps.geoDatasets.geom[rId];
    if (!geom || !geom[1]) {
      map.flyTo({
        center: [lng, lat],
        zoom: 16.5,
        pitch: 30,
        bearing: 0,
        duration: 900,
      });
      return;
    }
    const hwIdx = geom[0];
    const features: GeoJSON.Feature[] = geom[1].map((line) => ({
      type: 'Feature',
      properties: { rId, hw: hwIdx },
      geometry: { type: 'LineString', coordinates: line },
    }));
    // legacy flies to the road's vertex centroid (turf.centroid = coordinate
    // mean), not the row point — long roads centre correctly.
    let cLng = 0,
      cLat = 0,
      n = 0;
    for (const line of geom[1])
      for (const [x, y] of line) {
        cLng += x;
        cLat += y;
        n++;
      }
    const target: [number, number] = n ? [cLng / n, cLat / n] : [lng, lat];
    map.flyTo({
      center: target,
      zoom: 16.5,
      pitch: 30,
      bearing: 0,
      duration: 900,
    });
    (map.getSource('selected-road') as mapboxgl.GeoJSONSource)?.setData({
      type: 'FeatureCollection',
      features,
    });
    // re-raise the road, then the cluster/badge layers above it (legacy 5137-5141)
    try {
      map.moveLayer('selected-road-fill');
    } catch {
      /* ordering best-effort */
    }
    [
      'clusters-glow',
      'clusters',
      'cluster-count',
      'camera-badges',
      'camera-badges-selected',
    ].forEach((id) => {
      if (map.getLayer(id)) {
        try {
          map.moveLayer(id);
        } catch {
          /* ordering best-effort */
        }
      }
    });
  }

  // ── building badges (HTML markers) ─────────────────────────────────────────
  private buildingGroups(): {
    gId: string;
    name: string;
    lng: number;
    lat: number;
    count: number;
  }[] {
    const buildings = (
      this.deps.geoDatasets as unknown as { buildings?: unknown }
    ).buildings as
      | { gId: string; name: string; lng: number; lat: number }[]
      | null;
    if (!buildings) return [];
    const bidx: Record<string, { name: string; lng: number; lat: number }> = {};
    for (const b of buildings)
      bidx[String(b.gId)] = { name: b.name, lng: b.lng, lat: b.lat };
    const groups: Record<
      string,
      { gId: string; name: string; lng: number; lat: number; count: number }
    > = {};
    for (const c of this.deps.cameraStore.list()) {
      if (
        !c ||
        String(c.kind || '')
          .toLowerCase()
          .indexOf('road') >= 0
      )
        continue;
      const gId = String(c.gId != null ? c.gId : '');
      const meta = bidx[gId];
      if (!meta || meta.lng == null || meta.lat == null) continue;
      const g =
        groups[gId] ||
        (groups[gId] = {
          gId,
          name: meta.name || 'Building ' + gId,
          lng: meta.lng,
          lat: meta.lat,
          count: 0,
        });
      g.count++;
    }
    return Object.values(groups);
  }

  /** public: the fleet's tower pills share this projection (legacy
   *  _dmUpdatePillTails calls the same _buildingTailPx helper). */
  buildingTailPx(lng: number, lat: number): number {
    const m = this.map;
    const tr =
      m &&
      (
        m as unknown as {
          transform?: { mercatorMatrix?: number[]; projMatrix?: number[] };
        }
      ).transform;
    const M = tr && (tr.mercatorMatrix || tr.projMatrix);
    if (!m || !M) return 0;
    const H = m.getCanvas().clientHeight;
    const y = (alt: number) => {
      const mc = mapboxgl.MercatorCoordinate.fromLngLat([lng, lat], alt);
      const cy = M[1] * mc.x + M[5] * mc.y + M[9] * mc.z + M[13];
      const cw = M[3] * mc.x + M[7] * mc.y + M[11] * mc.z + M[15];
      if (cw <= 0) return null;
      return (1 - cy / cw) * 0.5 * H;
    };
    const y0 = y(0),
      y1 = y(BADGE_ALT);
    if (y0 == null || y1 == null) return 0;
    return Math.max(0, Math.min(60, Math.abs(y0 - y1)));
  }

  private renderBuildingClusters(): void {
    const m = this.map;
    if (!m) return;
    // ensure building coords are loaded, then (re)draw
    void this.deps.geoDatasets.loadBuildings().then(() => {
      if (this.map !== m) return; // destroyed / remounted while loading
      this.buildingMarkers.forEach((o) => {
        try {
          o.mk.remove();
        } catch {
          /* gone */
        }
      });
      this.buildingMarkers = [];
      if (!(m as unknown as { _bldTails?: boolean })._bldTails) {
        (m as unknown as { _bldTails?: boolean })._bldTails = true;
        m.on('render', () => {
          for (const o of this.buildingMarkers) {
            if (o.tail)
              o.tail.style.height =
                this.buildingTailPx(o.lng, o.lat).toFixed(1) + 'px';
          }
        });
      }
      for (const g of this.buildingGroups()) {
        const el = document.createElement('div');
        el.className = 'bld-cluster-marker';
        el.innerHTML =
          '<div class="bld-cluster-inner">' +
          '<svg class="bld-cluster-cam" viewBox="4 4 12 12" xmlns="http://www.w3.org/2000/svg"><path d="' +
          CAM_GLYPH_PATH +
          '"/></svg>' +
          '<span class="bld-cluster-count">' +
          g.count +
          '</span></div>' +
          '<div class="bld-cluster-tail"></div>';
        el.title =
          g.name + ' · ' + g.count + (g.count === 1 ? ' camera' : ' cameras');
        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const c0 = m.getCenter();
          const away =
            Math.hypot(c0.lng - g.lng, c0.lat - g.lat) > 0.0004 ||
            m.getZoom() < 16.4;
          if (away)
            m.easeTo({
              center: [g.lng, g.lat],
              zoom: Math.max(m.getZoom(), 16.5),
              duration: 480,
            });
          this.deps.onBuildingOpen(g.gId, g.lng, g.lat);
        });
        try {
          const mk = new mapboxgl.Marker({ element: el, anchor: 'bottom' })
            .setLngLat([g.lng, g.lat])
            .addTo(m);
          this.buildingMarkers.push({
            mk,
            tail: el.querySelector('.bld-cluster-tail'),
            lng: g.lng,
            lat: g.lat,
          });
        } catch {
          /* marker add failed */
        }
      }
    });
  }

  // ── click wiring ────────────────────────────────────────────────────────────
  private wireClicks(): void {
    const map = this.map;
    if (!map || (map as unknown as { _clicksWired?: boolean })._clicksWired)
      return;
    (map as unknown as { _clicksWired?: boolean })._clicksWired = true;

    map.on('click', 'clusters', (e) => {
      const f = map.queryRenderedFeatures(e.point, { layers: ['clusters'] });
      const clusterId = (f[0].properties as { cluster_id: number }).cluster_id;
      (
        map.getSource('cameras') as mapboxgl.GeoJSONSource
      ).getClusterExpansionZoom(clusterId, (err, zoom) => {
        if (err) return;
        map.easeTo({
          center: (f[0].geometry as GeoJSON.Point).coordinates as [
            number,
            number
          ],
          zoom: zoom ?? map.getZoom(),
        });
      });
    });

    // legacy handleCameraClick: badge click ONLY selects + reveals coverage —
    // the live popup is exclusively the drawer/table path (review finding).
    const onBadge = (e: mapboxgl.MapLayerMouseEvent) => {
      const feat = e.features && e.features[0];
      if (feat && feat.id != null) {
        this.selectCamera(feat.id as number, { fromMap: true });
      }
    };
    map.on('click', 'camera-badges', onBadge);
    map.on('click', 'camera-badges-selected', onBadge);

    map.on('click', (e) => {
      const feats = map.queryRenderedFeatures(e.point, {
        layers: ['camera-badges', 'camera-badges-selected', 'clusters'].filter(
          (id) => map.getLayer(id)
        ),
      });
      if (feats.length === 0) this.deselect();
    });

    map.on(
      'mouseenter',
      'clusters',
      () => (map.getCanvas().style.cursor = 'pointer')
    );
    map.on('mouseleave', 'clusters', () => (map.getCanvas().style.cursor = ''));

    // hover featureState — feeds the canvas overlay's breathing ring
    // (legacy map-main 3824-3844); the overlay reads {hover} off 'cameras'.
    let hoveredCam: number | string | null = null;
    const setCamHover = (id: number | string | null) => {
      if (hoveredCam === id) return;
      if (hoveredCam != null) {
        try {
          map.setFeatureState(
            { source: 'cameras', id: hoveredCam },
            { hover: false }
          );
        } catch {
          /* gone */
        }
      }
      hoveredCam = id;
      if (id != null) {
        try {
          map.setFeatureState({ source: 'cameras', id }, { hover: true });
        } catch {
          /* gone */
        }
      }
      map.triggerRepaint();
    };
    map.on('mousemove', 'camera-badges', (e) => {
      map.getCanvas().style.cursor = 'pointer';
      const f = e.features && e.features[0];
      setCamHover(f && f.id != null ? f.id : null);
    });
    map.on('mouseleave', 'camera-badges', () => {
      map.getCanvas().style.cursor = '';
      setCamHover(null);
    });
  }

  // ── 3D-building hover/select (buildings-3d.js port) ────────────────────────
  private bldSrc = 'composite';
  private bldLayer = 'building';
  /** legacy stroke envelope (buildings-3d.js layer 2): hovered/selected
   *  footprints buffered by STROKE_METERS=3 into a halo bigger than the
   *  building, so the highlight reads clearly around the footprint. */
  private hlHover: GeoJSON.Feature[] | null = null;
  private hlSelected: GeoJSON.Feature[] | null = null;
  /** DB-first yellow (Amjad 2026-07-16: "bind it from the database"): stored
   *  models win over tile-derived halos — same source as the dashboard. */
  private bldFlat: BuildingLite[] | null = null;
  private bldModelCache = new Map<string, BuildingModelDoc | null>();
  private bldHoverLngLat: { lng: number; lat: number } | null = null;
  private bldSelected = new Set<string | number>();
  private bldHovered = new Set<string | number>();
  private bldHoverTimer: ReturnType<typeof setTimeout> | null = null;
  private bldLastHover: string | number | null = null;
  private bldWired = false;

  private installBuildingLayers(): void {
    const map = this.map;
    if (!map) return;
    try {
      if (!map.isStyleLoaded()) return;
    } catch {
      return;
    }
    const style = (() => {
      try {
        return map.getStyle();
      } catch {
        return null;
      }
    })();
    if (!style) return;
    const sources = style.sources || {};
    if ((sources as Record<string, unknown>)['composite']) {
      this.bldSrc = 'composite';
    } else {
      this.bldSrc = 'mapbox-streets-overlay';
      if (!map.getSource('mapbox-streets-overlay')) {
        try {
          map.addSource('mapbox-streets-overlay', {
            type: 'vector',
            url: 'mapbox://mapbox.mapbox-streets-v8',
          });
        } catch {
          /* add failed */
        }
      }
    }
    if (!map.getLayer('3d-buildings')) {
      try {
        map.addLayer({
          id: '3d-buildings',
          source: this.bldSrc,
          'source-layer': this.bldLayer,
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
        /* layer add failed */
      }
      // NOTE (Amjad 2026-07-16): the Standard basemap's own 3D buildings
      // STAY ON — legacy showed them alongside the yellow highlights. They
      // occlude this fill layer (taller, different data), which is exactly
      // why legacy added layer 2: the 3-metre halo below is the VISIBLE
      // yellow model; this layer is the hit-test + in-place tint.
    }
    // the 3-metre halo source + layer (legacy layer 2 — optional: a failure
    // here must not break the main hover/select layer).
    if (!map.getSource('building-highlight')) {
      try {
        map.addSource('building-highlight', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
      } catch {
        /* halo optional */
      }
    }
    if (
      map.getSource('building-highlight') &&
      !map.getLayer('building-highlight-layer')
    ) {
      try {
        map.addLayer({
          id: 'building-highlight-layer',
          source: 'building-highlight',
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
        map.moveLayer('building-highlight-layer');
      } catch {
        /* halo optional */
      }
      // keep camera cluster + badge layers above the highlights (legacy:
      // pins stay visible; symbol layers only block clicks on the icon).
      [
        'clusters-glow',
        'clusters',
        'cluster-count',
        'camera-badges',
        'camera-badges-selected',
      ].forEach((id) => {
        if (map.getLayer(id)) {
          try {
            map.moveLayer(id);
          } catch {
            /* ordering best-effort */
          }
        }
      });
    }
    if (!this.bldWired) this.wireBuildingHover();
    // the shared buildings list — record lookup for the DB model binding
    if (!this.bldFlat)
      void this.deps.geoDatasets
        .loadBuildings()
        .then((f) => (this.bldFlat = f))
        .catch(() => undefined);
  }

  private queryBuildingAt(
    point: mapboxgl.PointLike
  ): mapboxgl.MapboxGeoJSONFeature | null {
    const map = this.map;
    if (!map) return null;
    let f: mapboxgl.MapboxGeoJSONFeature[] = [];
    try {
      f = map.queryRenderedFeatures(point, { layers: ['3d-buildings'] });
    } catch {
      return null;
    }
    return f[0] || null;
  }

  private setBldState(
    id: string | number,
    key: 'selected' | 'hover',
    v: boolean
  ): void {
    try {
      this.map!.setFeatureState(
        { source: this.bldSrc, sourceLayer: this.bldLayer, id },
        { [key]: v }
      );
    } catch {
      /* feature not in tile */
    }
  }

  private wireBuildingHover(): void {
    const map = this.map;
    if (!map) return;
    this.bldWired = true;

    map.on('click', (e) => {
      const camHit = map.queryRenderedFeatures(e.point, {
        layers: ['camera-badges', 'camera-badges-selected', 'clusters'].filter(
          (id) => map.getLayer(id)
        ),
      });
      if (camHit.length) return;
      const clicked = this.queryBuildingAt(e.point);
      if (!clicked || clicked.id == null) return;
      this.deps.onBuildingOpen(String(clicked.id), e.lngLat.lng, e.lngLat.lat);
    });

    map.on('mousemove', (e) => {
      const camHit = map.queryRenderedFeatures(e.point, {
        layers: ['camera-badges', 'camera-badges-selected', 'clusters'].filter(
          (id) => map.getLayer(id)
        ),
      });
      if (camHit.length) {
        if (this.bldLastHover != null) {
          this.clearBldHover();
          this.bldLastHover = null;
        }
        return;
      }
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
        this.hoverBuilding(hovered);
      }, 50);
    });
  }

  private hoverBuilding(feature: mapboxgl.MapboxGeoJSONFeature): void {
    const group = this.groupBuildings(feature);
    for (const f of group) {
      if (f.id != null) {
        this.setBldState(f.id, 'hover', true);
        this.bldHovered.add(f.id);
      }
    }
    // legacy hoverFeatures: no hover halo over an already-selected group
    const overlapsSelected = group.some(
      (f) => f.id != null && this.bldSelected.has(f.id)
    );
    this.hlHover = overlapsSelected
      ? null
      : this.buildStrokeFeatures(group, 'hover');
    this.updateHighlightSource();
    // DB-first: swap in the stored model once resolved (same DB the
    // dashboard writes — any model edit shows here identically)
    const hoverId = this.bldLastHover;
    const ll = this.bldHoverLngLat;
    if (overlapsSelected || !ll) return;
    const rec = this.findBuildingNearFlat(ll.lng, ll.lat);
    if (!rec) return;
    const apply = (m: BuildingModelDoc | null): void => {
      if (!m || this.bldLastHover !== hoverId || !this.hlHover) return;
      this.hlHover = this.normalizeModelFeatures(m, 'hover');
      this.updateHighlightSource();
    };
    if (this.bldModelCache.has(rec.gId)) {
      apply(this.bldModelCache.get(rec.gId) ?? null);
      return;
    }
    void fetchBuildingModel(rec.gId).then((m) => {
      this.bldModelCache.set(rec.gId, m);
      apply(m);
    });
  }

  /** legacy findBuildingNearLngLat over the shared flat list (0.005° box,
   *  min squared distance) — maps a map point to its DB record. */
  private findBuildingNearFlat(lng: number, lat: number): BuildingLite | null {
    const flat = this.bldFlat;
    if (!flat) return null;
    const r = 0.005;
    let best: BuildingLite | null = null;
    let bestDist = Infinity;
    for (const b of flat) {
      if (b.lng < lng - r || b.lng > lng + r) continue;
      if (b.lat < lat - r || b.lat > lat + r) continue;
      const dx = b.lng - lng;
      const dy = b.lat - lat;
      const d = dx * dx + dy * dy;
      if (d < bestDist) {
        bestDist = d;
        best = b;
      }
    }
    return best;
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
    const src = this.map?.getSource('building-highlight') as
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

  /** the hovered/clicked building's OWN pieces, by source identity — the
   *  shared rule (Amjad 2026-07-17: proximity fused touching neighbours). */
  private groupBuildings(
    clicked: mapboxgl.MapboxGeoJSONFeature
  ): mapboxgl.MapboxGeoJSONFeature[] {
    const map = this.map;
    if (!map) return [clicked];
    let raw: mapboxgl.MapboxGeoJSONFeature[] = [];
    try {
      raw = map.querySourceFeatures(this.bldSrc, {
        sourceLayer: this.bldLayer,
        filter: ['==', 'extrude', 'true'],
      });
    } catch {
      raw = [];
    }
    if (!raw.length) return [clicked];
    return groupBySourceIdentity(clicked, raw);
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

  // ── camera pin canvas overlay (stems + heading + hover + selected) ──────────

  /** Extra symbol layers the stems overlay must also stem (dummy fleet).
   *  Legacy hooks map-main 997/1019 pushed 'dm-cams-pt'/'dm-cams-pt-probe'
   *  into the hardcoded arrays; here modules register instead. The probe
   *  list is held for a future occlusion-diff port — today's overlay draws
   *  occluded:false, so only the pin layers feed queryRenderedFeatures. */
  private extraStemPinLayers: string[] = [];
  private extraStemProbeLayers: string[] = [];
  registerStemLayers(pinLayerId: string, probeLayerId: string): void {
    if (!this.extraStemPinLayers.includes(pinLayerId))
      this.extraStemPinLayers.push(pinLayerId);
    if (!this.extraStemProbeLayers.includes(probeLayerId))
      this.extraStemProbeLayers.push(probeLayerId);
  }

  private setupStems2D(): void {
    const map = this.map;
    if (!map) return;
    const mapAny = map as unknown as {
      _stemsReady?: boolean;
      _stemRedraw?: (m: Matrix) => void;
      _overlayAnim?: boolean;
    };
    let redraw = this.stemRedraw;

    if (!mapAny._stemsReady) {
      mapAny._stemsReady = true;
      const mapContainer = map.getContainer();
      const canvas = document.createElement('canvas');
      canvas.style.cssText =
        'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;';
      mapContainer.appendChild(canvas);
      this.stemCanvas = canvas;
      const ctx = canvas.getContext('2d')!;
      const RING_R = BADGE_PX * 1.55;
      const HOVER_R = BADGE_PX * 1.42;
      const STEM_GAP = BADGE_PX - 2;
      void RING_R;

      const resize = () => {
        const dpr = window.devicePixelRatio || 1;
        const rect = mapContainer.getBoundingClientRect();
        canvas.width = Math.max(1, Math.round(rect.width * dpr));
        canvas.height = Math.max(1, Math.round(rect.height * dpr));
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      };
      resize();
      map.on('resize', resize);
      window.addEventListener('resize', resize);
      this.winResize = resize; // removed in destroy()

      const project = (m: Matrix, x: number, y: number, z: number) => {
        const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
        const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
        const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
        if (cw <= 0) return null;
        return { x: cx / cw, y: cy / cw };
      };

      redraw = (matrix: Matrix) => {
        const dpr = window.devicePixelRatio || 1;
        const w = canvas.width / dpr;
        const h = canvas.height / dpr;
        ctx.clearRect(0, 0, w, h);
        const showAllPins = map.getZoom() >= 15.5;
        const hasSelected = this.selectedCamId != null;
        if (!showAllPins && !hasSelected) {
          mapAny._overlayAnim = false;
          return;
        }
        const queryLayers = showAllPins
          ? [
              'camera-badges',
              'camera-badges-selected',
              ...this.extraStemPinLayers,
            ]
          : ['camera-badges-selected'];
        let feats: mapboxgl.MapboxGeoJSONFeature[];
        try {
          feats = map.queryRenderedFeatures({
            layers: queryLayers.filter((id) => map.getLayer(id)),
          });
        } catch {
          return;
        }
        if (!feats || !feats.length) {
          mapAny._overlayAnim = false;
          return;
        }
        const pins: {
          gx: number;
          gy: number;
          tx: number;
          ty: number;
          offline: boolean;
          hover: boolean;
          selected: boolean;
          occluded: boolean;
          compass: number | null;
        }[] = [];
        const seen = new Set<number | string>();
        for (const f of feats) {
          if (f.id != null) {
            if (seen.has(f.id)) continue;
            seen.add(f.id);
          }
          const c = (f.geometry as GeoJSON.Point).coordinates;
          const g = mapboxgl.MercatorCoordinate.fromLngLat([c[0], c[1]], 0);
          const t = mapboxgl.MercatorCoordinate.fromLngLat(
            [c[0], c[1]],
            BADGE_ALT
          );
          const gP = project(matrix, g.x, g.y, g.z);
          const tP = project(matrix, t.x, t.y, t.z);
          if (!gP || !tP) continue;
          const srcId =
            f.source === 'cameras-selected' ? null : f.source || 'cameras';
          const fs =
            srcId && f.id != null
              ? map.getFeatureState({ source: srcId, id: f.id }) || {}
              : {};
          const props = f.properties || {};
          pins.push({
            gx: (gP.x + 1) * 0.5 * w,
            gy: (1 - gP.y) * 0.5 * h,
            tx: (tP.x + 1) * 0.5 * w,
            ty: (1 - tP.y) * 0.5 * h,
            offline: !!props['offline'],
            hover: !!(fs as { hover?: boolean }).hover,
            selected: this.selectedCamId != null && f.id === this.selectedCamId,
            occluded: false,
            compass: props['compass'] != null ? +props['compass'] : null,
          });
        }
        if (!pins.length) {
          mapAny._overlayAnim = false;
          return;
        }
        const time = performance.now() / 1000;
        let needsAnim = false;

        // stems
        for (const p of pins) {
          const dx = p.tx - p.gx,
            dy = p.ty - p.gy;
          const dist = Math.hypot(dx, dy);
          if (dist < 1) continue;
          const ux = dx / dist,
            uy = dy / dist;
          const nx = -uy,
            ny = ux;
          const stop = Math.min(STEM_GAP, dist * 0.55);
          const topX = p.tx - ux * stop,
            topY = p.ty - uy * stop;
          const ht = STEM_W_TOP * 0.5,
            hb = STEM_W_BOT * 0.5;
          const grad = ctx.createLinearGradient(topX, topY, p.gx, p.gy);
          const mul = p.occluded ? OCCLUDED_ALPHA : 1;
          grad.addColorStop(0, `rgba(255,255,255,${STEM_ALPHA_TOP * mul})`);
          grad.addColorStop(1, `rgba(255,255,255,${STEM_ALPHA_BOT * mul})`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(topX - nx * ht, topY - ny * ht);
          ctx.lineTo(topX + nx * ht, topY + ny * ht);
          ctx.lineTo(p.gx + nx * hb, p.gy + ny * hb);
          ctx.lineTo(p.gx - nx * hb, p.gy - ny * hb);
          ctx.closePath();
          ctx.fill();
        }
        // heading wedge
        for (const p of pins) {
          if (p.compass == null) continue;
          const rad = (p.compass * Math.PI) / 180;
          const dirX = Math.sin(rad),
            dirY = -Math.cos(rad);
          const perpX = -dirY,
            perpY = dirX;
          const gap = BADGE_PX * 0.74,
            len = BADGE_PX * 0.78,
            halfW = BADGE_PX * 0.38;
          const baseX = p.tx + dirX * gap,
            baseY = p.ty + dirY * gap;
          ctx.beginPath();
          ctx.moveTo(baseX + dirX * len, baseY + dirY * len);
          ctx.lineTo(baseX + perpX * halfW, baseY + perpY * halfW);
          ctx.lineTo(baseX - perpX * halfW, baseY - perpY * halfW);
          ctx.closePath();
          ctx.fillStyle = 'rgba(242,15,102,0.98)';
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.strokeStyle = 'rgba(255,255,255,0.7)';
          ctx.stroke();
        }
        // hover ring
        for (const p of pins) {
          if (!p.hover || p.selected) continue;
          needsAnim = true;
          const breath = 0.5 + 0.5 * Math.sin(time * Math.PI * 1.2);
          ctx.strokeStyle = `rgba(255,255,255,${0.35 + breath * 0.45})`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(p.tx, p.ty, HOVER_R + breath * 1.2, 0, Math.PI * 2);
          ctx.stroke();
        }
        // selected halo + sonar
        for (const p of pins) {
          if (!p.selected) continue;
          needsAnim = true;
          const haloR = BADGE_PX * 1.95;
          const halo = ctx.createRadialGradient(
            p.tx,
            p.ty,
            BADGE_PX * 0.9,
            p.tx,
            p.ty,
            haloR
          );
          halo.addColorStop(0, 'rgba(255,255,255,0.30)');
          halo.addColorStop(0.55, 'rgba(255,255,255,0.08)');
          halo.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(p.tx, p.ty, haloR, 0, Math.PI * 2);
          ctx.fill();
          ctx.lineWidth = 1.5;
          for (let k = 0; k < 2; k++) {
            const phase = (time / 2.2 + k * 0.5) % 1;
            const eased = 1 - Math.pow(1 - phase, 2);
            const r =
              BADGE_PX * 1.05 + (BADGE_PX * 2.65 - BADGE_PX * 1.05) * eased;
            ctx.strokeStyle = `rgba(255,255,255,${
              Math.pow(1 - phase, 1.4) * 0.75
            })`;
            ctx.beginPath();
            ctx.arc(p.tx, p.ty, r, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        mapAny._overlayAnim = needsAnim;
      };
      mapAny._stemRedraw = redraw;
      this.stemRedraw = redraw;
    } else {
      redraw = mapAny._stemRedraw!;
      this.stemRedraw = redraw;
    }

    if (!map.getLayer('camera-stems-2d-driver')) {
      map.addLayer({
        id: 'camera-stems-2d-driver',
        type: 'custom',
        renderingMode: '3d',
        onAdd: () => {},
        render: (_gl: WebGLRenderingContext, matrix: Matrix) => {
          redraw!(matrix);
          if (mapAny._overlayAnim) map.triggerRepaint();
        },
      } as unknown as mapboxgl.CustomLayerInterface);
    }
  }
}
