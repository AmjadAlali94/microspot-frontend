// libs/micropolis/src/lib/modules/map/core/building-query.ts
// Framework-free port of the buildings-3d.js FULL footprint query helpers
// (scripts/buildings-3d.js: getTurfPoly 94-101, getAllBuildings 181-189,
// groupByBufferedFootprint 190-224, expandToAllTilePieces 225-240,
// queryBuildingAt 494-510, _queryBuildingFeaturesAt 1097-1127) plus the
// local-metre math of dash-building3d.js (lngLatToMeters 800-808,
// featuresToLocalPolygons 811-832, featuresCentroid 834-849,
// mergePartsByHeight 3053-3115, _homeGhostSurroundings 2133-2173).
//
// Distinct from the hover-only grouping already inside MapShellController
// (private, not exported) — self-contained per the checkpoint-2a brief.
import mapboxgl from 'mapbox-gl';
import buffer from '@turf/buffer';
import bbox from '@turf/bbox';
import booleanIntersects from '@turf/boolean-intersects';
import union from '@turf/union';
import {
  featureCollection,
  polygon as turfPolygon,
  multiPolygon as turfMultiPolygon,
} from '@turf/helpers';
import { BuildingPart } from './models/building.model';

/** legacy buildings-3d.js constants */
export const BUFFER_METERS = 2;
export const DEFAULT_FLOOR_HEIGHT_M = 3.5;

/** legacy computeFloorCount (dash-building3d.js 798). */
export function computeFloorCount(h: number): number {
  return Math.max(1, Math.round((h || 30) / DEFAULT_FLOOR_HEIGHT_M));
}

type BldFeature = mapboxgl.MapboxGeoJSONFeature;

/** legacy getTurfPoly — tile feature → turf (Multi)Polygon feature. */
export function getTurfPoly(feature: {
  geometry?: GeoJSON.Geometry | null;
}): GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon> | null {
  if (!feature.geometry) return null;
  try {
    if (feature.geometry.type === 'Polygon')
      return turfPolygon(feature.geometry.coordinates);
    if (feature.geometry.type === 'MultiPolygon')
      return turfMultiPolygon(feature.geometry.coordinates);
  } catch {
    return null;
  }
  return null;
}

/**
 * Building source/source-layer detection — the Standard-based style keeps
 * buildings in 'composite'; otherwise the app adds 'mapbox-streets-overlay'
 * (same detection MapShellController.installBuildingLayers performs — the
 * overlay source therefore already exists by the time the stage queries).
 */
export function detectBuildingSource(map: mapboxgl.Map): {
  src: string;
  layer: string;
} {
  let src = 'composite';
  try {
    const sources = map.getStyle()?.sources || {};
    if (!(sources as Record<string, unknown>)['composite'])
      src = 'mapbox-streets-overlay';
  } catch {
    /* style mid-load — composite default */
  }
  return { src, layer: 'building' };
}

/** legacy queryBuildingAt — hit-test layer first, rendered-scan fallback. */
export function queryBuildingAtPoint(
  map: mapboxgl.Map,
  point: mapboxgl.PointLike
): BldFeature | null {
  if (map.getLayer('3d-buildings')) {
    try {
      const hits = map.queryRenderedFeatures(point, {
        layers: ['3d-buildings'],
      });
      if (hits.length) return hits[0];
    } catch {
      /* layer mid-rebuild */
    }
  }
  try {
    const { layer } = detectBuildingSource(map);
    const all = map.queryRenderedFeatures(point);
    const bldg = all.find(
      (f) =>
        f.layer &&
        (f.layer as { 'source-layer'?: string })['source-layer'] === layer &&
        f.properties?.['extrude'] === 'true'
    );
    return bldg || null;
  } catch {
    return null;
  }
}

/** legacy getAllBuildings — source features first, rendered fallback. */
function getAllBuildings(map: mapboxgl.Map): BldFeature[] {
  const { src, layer } = detectBuildingSource(map);
  let features: BldFeature[] = [];
  try {
    features = map.querySourceFeatures(src, {
      sourceLayer: layer,
      filter: ['==', 'extrude', 'true'],
    });
  } catch {
    features = [];
  }
  if (features.length === 0) {
    try {
      features = map.queryRenderedFeatures({ layers: ['3d-buildings'] });
    } catch {
      features = [];
    }
  }
  return features;
}

function bboxOverlap(b1: number[], b2: number[], margin = 0): boolean {
  return !(
    b1[2] + margin < b2[0] ||
    b1[0] - margin > b2[2] ||
    b1[3] + margin < b2[1] ||
    b1[1] - margin > b2[3]
  );
}

/**
 * legacy groupByBufferedFootprint — expand the clicked feature to every
 * touching piece via 2m-buffered footprint proximity (BFS).
 */
export function groupByBufferedFootprint(
  map: mapboxgl.Map,
  clickedFeature: BldFeature
): BldFeature[] {
  const raw = getAllBuildings(map);
  const seen = new Set<string | number>();
  interface Item {
    feature: BldFeature;
    poly: GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon>;
    box: number[];
    buffered: GeoJSON.Feature | null;
    checked: boolean;
  }
  const unique: Item[] = [];
  for (const f of raw) {
    if (f.id != null) {
      if (seen.has(f.id)) continue;
      seen.add(f.id);
    }
    const poly = getTurfPoly(f);
    if (!poly) continue;
    unique.push({
      feature: f,
      poly,
      box: bbox(poly) as number[],
      buffered: null,
      checked: false,
    });
  }
  const start =
    unique.find((it) => it.feature.id === clickedFeature.id) || unique[0];
  if (!start) return [clickedFeature];
  const buf = (
    p: GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon>
  ): GeoJSON.Feature => {
    try {
      return (buffer(p, BUFFER_METERS, { units: 'meters' }) ||
        p) as GeoJSON.Feature;
    } catch {
      return p as GeoJSON.Feature;
    }
  };
  start.buffered = buf(start.poly);
  const group: Item[] = [start];
  const queue: Item[] = [start];
  start.checked = true;
  const margin = BUFFER_METERS / 111000;
  while (queue.length) {
    const current = queue.shift()!;
    for (const c of unique) {
      if (c.checked) continue;
      if (!bboxOverlap(current.box, c.box, margin)) continue;
      try {
        if (booleanIntersects(current.buffered as GeoJSON.Feature, c.poly)) {
          c.checked = true;
          c.buffered = buf(c.poly);
          group.push(c);
          queue.push(c);
        }
      } catch {
        /* turf hiccup — skip candidate */
      }
    }
  }
  return group.map((g) => g.feature);
}

/**
 * legacy expandToAllTilePieces — re-query the source for EVERY tile piece
 * carrying one of the grouped ids (vector tiles split buildings across
 * tiles; the rendered query returns only the clicked tile's pieces).
 */
export function expandToAllTilePieces(
  map: mapboxgl.Map,
  grouped: BldFeature[]
): BldFeature[] {
  const ids = new Set(grouped.map((f) => f.id).filter((id) => id != null));
  if (ids.size === 0) return grouped;
  const { src, layer } = detectBuildingSource(map);
  let all: BldFeature[] = [];
  try {
    all = map.querySourceFeatures(src, {
      sourceLayer: layer,
      filter: ['==', 'extrude', 'true'],
    });
  } catch {
    return grouped;
  }
  const matched = all.filter((f) => f.id != null && ids.has(f.id));
  return matched.length >= grouped.length ? matched : grouped;
}

/**
 * legacy `window._queryBuildingFeaturesAt(lng, lat, noFly)` — the FULL
 * footprint query: tile-settle retry (15 × 100ms polls — a single query
 * often fires before fill-extrusion is queryable, legacy v239 note), then
 * grouping + expansion to all tile pieces.
 *
 * `noFly` defaults to TRUE for the stage path (v1089: the badge click's
 * easeTo glide is the ONLY camera move — this function firing its own
 * top-down flyTo mid-glide was the orientation "flip" bug). When noFly is
 * false and the camera is far, the legacy top-down flight is reproduced.
 */
export async function queryBuildingFeaturesAt(
  map: mapboxgl.Map,
  lng: number,
  lat: number,
  noFly = true
): Promise<BldFeature[] | null> {
  const currentZoom = map.getZoom();
  const center = map.getCenter();
  const distance = Math.hypot(center.lng - lng, center.lat - lat);
  const needFly = !noFly && (currentZoom < 15.5 || distance > 0.003);
  if (needFly) {
    map.flyTo({
      center: [lng, lat],
      zoom: 17,
      pitch: 0,
      bearing: 0,
      duration: 600,
    });
    await new Promise((r) => map.once('moveend', () => r(null)));
  }
  let clicked: BldFeature | null = null;
  for (let i = 0; i < 15; i++) {
    const point = map.project([lng, lat]);
    clicked = queryBuildingAtPoint(map, point);
    if (clicked) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  if (!clicked) {
    console.warn(
      '[bld query] no building queryable at',
      lng,
      lat,
      '· zoom',
      map.getZoom().toFixed(2)
    );
    return null;
  }
  const grouped = groupByBufferedFootprint(map, clicked);
  return expandToAllTilePieces(map, grouped);
}

// ── local-metre math (dash-building3d.js) ────────────────────────────────────

/** legacy lngLatToMeters — equirectangular metres around origin (x=E, y=N). */
export function lngLatToMeters(
  ll: [number, number] | number[],
  origin: { lng: number; lat: number }
): { x: number; y: number } {
  const R = 6378137;
  const lat0 = (origin.lat * Math.PI) / 180;
  return {
    x: (ll[0] - origin.lng) * (Math.PI / 180) * R * Math.cos(lat0),
    y: (ll[1] - origin.lat) * (Math.PI / 180) * R,
  };
}

/** legacy featuresCentroid — vertex mean of all outer rings, in lng/lat. */
export function featuresCentroid(
  features: { geometry?: GeoJSON.Geometry | null }[]
): { lng: number; lat: number } | null {
  let sLng = 0,
    sLat = 0,
    n = 0;
  for (const f of features) {
    const g = f.geometry;
    if (!g) continue;
    const polys =
      g.type === 'Polygon'
        ? [g.coordinates]
        : g.type === 'MultiPolygon'
        ? g.coordinates
        : [];
    for (const poly of polys) {
      for (const pt of poly[0]) {
        sLng += pt[0];
        sLat += pt[1];
        n++;
      }
    }
  }
  return n ? { lng: sLng / n, lat: sLat / n } : null;
}

/**
 * legacy featuresToLocalPolygons — tile features → local-metre parts
 * (outer ring per polygon; holes coalesced away, exactly like legacy).
 */
export function featuresToLocalPolygons(
  features: {
    geometry?: GeoJSON.Geometry | null;
    properties?: Record<string, unknown> | null;
  }[],
  origin: { lng: number; lat: number }
): BuildingPart[] {
  const out: BuildingPart[] = [];
  for (const f of features) {
    const height = (f.properties?.['height'] as number) || 30;
    const minHeight = (f.properties?.['min_height'] as number) || 0;
    const g = f.geometry;
    if (!g) continue;
    const polys =
      g.type === 'Polygon'
        ? [g.coordinates]
        : g.type === 'MultiPolygon'
        ? g.coordinates
        : [];
    for (const poly of polys) {
      const outer = poly[0];
      if (!outer || outer.length < 3) continue;
      const ring = outer.map((c) => {
        const m = lngLatToMeters(c as number[], origin);
        return [m.x, m.y] as [number, number];
      });
      out.push({ ring, minHeight, height });
    }
  }
  return out;
}

/**
 * legacy mergePartsByHeight — bucket parts by (height, minHeight) at 1cm
 * precision and turf-union each bucket, so tile pieces of one storey fuse
 * into single rings. Failure keeps the raw parts (legacy safety).
 *
 * NOTE (v1075): the returned rings are OPEN (turf's closing vertex is
 * stripped) — corner rounding downstream MUST close the ring first.
 */
export function mergePartsByHeight(polys: BuildingPart[]): BuildingPart[] {
  if (!polys || polys.length < 2) return polys || [];
  const buckets = new Map<string, BuildingPart[]>();
  for (const p of polys) {
    const key =
      Math.round((p.height || 0) * 100) +
      '_' +
      Math.round((p.minHeight || 0) * 100);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(p);
  }
  const out: BuildingPart[] = [];
  const openRing = (ring: number[][]): [number, number][] => {
    const closed =
      ring[0][0] === ring[ring.length - 1][0] &&
      ring[0][1] === ring[ring.length - 1][1];
    return (closed ? ring.slice(0, -1) : ring.slice()) as [number, number][];
  };
  for (const group of buckets.values()) {
    if (group.length === 1) {
      out.push(group[0]);
      continue;
    }
    try {
      const feats = group.map((p) => {
        // turf needs a closed ring — duplicate the first vertex if needed.
        const r = p.ring.slice();
        const a = r[0],
          z = r[r.length - 1];
        if (a[0] !== z[0] || a[1] !== z[1]) r.push([a[0], a[1]]);
        return turfPolygon([r]);
      });
      const fused = union(featureCollection(feats));
      if (!fused || !fused.geometry) {
        for (const p of group) out.push(p);
        continue;
      }
      const meta = { minHeight: group[0].minHeight, height: group[0].height };
      const g = fused.geometry;
      if (g.type === 'Polygon') {
        out.push({ ring: openRing(g.coordinates[0]), ...meta });
      } else if (g.type === 'MultiPolygon') {
        for (const poly of g.coordinates) {
          out.push({ ring: openRing(poly[0]), ...meta });
        }
      } else {
        for (const p of group) out.push(p);
      }
    } catch (e) {
      console.warn(
        '[bld3d] union failed in mergePartsByHeight, keeping raw parts:',
        (e as Error)?.message
      );
      for (const p of group) out.push(p);
    }
  }
  return out;
}

/**
 * legacy `_homeGhostSurroundings` (dash-building3d.js 2133-2173) — every
 * OTHER building currently rendered in the viewport, in the model's
 * local-metre space. Queried FRESH on every stage open (v1074: a cached
 * model must get ghosts matching the CURRENT view), so this is a free
 * function, not part of the cached BuildingModel. Focus building + its
 * tile duplicates are excluded geometrically (footprint bbox + 6m margin);
 * hard cap 400 parts. Any failure returns what was collected (or []).
 */
export function ghostSurroundings(
  map: mapboxgl.Map,
  origin: { lng: number; lat: number },
  polys: BuildingPart[]
): BuildingPart[] {
  const surroundings: BuildingPart[] = [];
  try {
    const layers: string[] = [];
    for (const lyr of map.getStyle()?.layers || []) {
      if (lyr.type === 'fill-extrusion') layers.push(lyr.id);
    }
    const all = layers.length
      ? map.queryRenderedFeatures({ layers }) || []
      : [];
    let sMinX = Infinity,
      sMaxX = -Infinity,
      sMinY = Infinity,
      sMaxY = -Infinity;
    for (const p of polys) {
      for (const q of p.ring) {
        if (q[0] < sMinX) sMinX = q[0];
        if (q[0] > sMaxX) sMaxX = q[0];
        if (q[1] < sMinY) sMinY = q[1];
        if (q[1] > sMaxY) sMaxY = q[1];
      }
    }
    for (const f of all) {
      const g = f.geometry;
      if (!g) continue;
      const height = ((f.properties && f.properties['height']) as number) || 30;
      const minHeight =
        ((f.properties && f.properties['min_height']) as number) || 0;
      const rawPolys =
        g.type === 'Polygon'
          ? [g.coordinates]
          : g.type === 'MultiPolygon'
          ? g.coordinates
          : [];
      for (const poly of rawPolys) {
        const outer = poly[0];
        if (!outer || outer.length < 3) continue;
        const ring = outer.map((c) => {
          const mm = lngLatToMeters(c as number[], origin);
          return [mm.x, mm.y] as [number, number];
        });
        let cxx = 0,
          cyy = 0;
        for (const q of ring) {
          cxx += q[0];
          cyy += q[1];
        }
        cxx /= ring.length;
        cyy /= ring.length;
        if (
          cxx > sMinX - 6 &&
          cxx < sMaxX + 6 &&
          cyy > sMinY - 6 &&
          cyy < sMaxY + 6
        )
          continue;
        surroundings.push({ ring, minHeight, height });
        if (surroundings.length >= 400) break;
      }
      if (surroundings.length >= 400) break;
    }
  } catch {
    /* best-effort — ghosts are decorative */
  }
  return surroundings;
}
