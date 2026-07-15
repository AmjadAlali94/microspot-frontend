// libs/micropolis/src/lib/modules/map/core/models/building.model.ts
// BuildingModel — the footprint model the building stage + right panel render.
// Shape is VERBATIM what legacy `_bldHomeModel` (scripts/dash-building3d.js
// 2082-2125) resolved and returned, plus the identity fields (gId/name) the
// legacy code carried separately via `findBuildingByGId`.
//
// NOT carried over: legacy also attached `surroundings` (ghost city) to the
// return — but the ghosts are re-queried FRESH on every stage open (legacy
// `window._bldHomeGhosts`, v1074 note: a cached model must still get ghosts
// matching the CURRENT view). They therefore live outside the cached model —
// see `ghostSurroundings()` in core/building-query.ts.

/** One extruded footprint part in LOCAL METRES around the model origin. */
export interface BuildingPart {
  /**
   * OPEN exterior ring (no duplicated closing vertex — legacy
   * `mergePartsByHeight` strips it). Each vertex is [x, y] where
   * x = metres EAST of the origin, y = metres NORTH of the origin
   * (legacy `lngLatToMeters`, dash-building3d.js 800-808).
   *
   * v1075 contract: corner rounding must run on CLOSED rings only —
   * close the ring (repeat vertex 0) BEFORE rounding or squares lose
   * their last corner.
   */
  ring: [number, number][];
  /** Mapbox `min_height` property of the source feature (default 0). */
  minHeight: number;
  /**
   * Mapbox `height` property (default 30) — overwritten by the dashboard's
   * saved height edit (`microspot_building_edits_v1` .modified[gId].maxH)
   * when present, exactly like legacy.
   */
  height: number;
}

/**
 * The resolved building model (per-gId cached by BuildingModelService).
 * Legacy source of each field in the doc comments.
 */
export interface BuildingModel {
  /** Building gId (string form of the map feature / dataset id). */
  gId: string;
  /** Display name from the buildings dataset ('' when unnamed). */
  name: string;
  /**
   * Footprint parts: tile features → grouped (buffered-footprint proximity)
   * → expanded to all tile pieces → local-metre rings → merged by
   * (height, minHeight) bucket via turf union (legacy `mergePartsByHeight`).
   */
  polys: BuildingPart[];
  /**
   * Total building height in metres: max part height (fallback 30), then the
   * dashboard's saved height edit wins (legacy 2102-2112).
   */
  maxH: number;
  /**
   * Floor count: saved override from localStorage `microspot_bld_floors`
   * (number map keyed by gId) wins; else `max(1, round(maxH / 3.5))`
   * (legacy `computeFloorCount`, DEFAULT_FLOOR_HEIGHT_M = 3.5).
   */
  floorCount: number;
  /**
   * Model origin in lng/lat — vertex centroid of all footprint features
   * (legacy `featuresCentroid`). All local-metre spaces (footprint rings,
   * ghost buildings, plan elements via the shared editor-session origin,
   * v1073 invariant) are centred here. The stage transform for plan
   * elements is (east − cx, h, −(north − cy)).
   */
  origin: { lng: number; lat: number };
}
