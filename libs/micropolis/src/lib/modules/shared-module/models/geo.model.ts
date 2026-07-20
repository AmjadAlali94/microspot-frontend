// libs/micropolis/src/lib/modules/shared-module/models/geo.model.ts
// Geo dataset types (public/geo/*.json — shapes verbatim from the legacy
// data/*.js globals). Moved here from camera-wizard/core/models/camera.model.ts
// when the map feature became a second consumer (map DECOMPOSITION D5);
// camera.model.ts re-exports them so wizard imports stay untouched.

/**
 * [gId, maxH(m), partCount, lng, lat, name?, category?, landmark?, floors?,
 *  nameAr?, osmId?]
 *
 * maxH is NULLABLE (Amjad 2026-07-17): no source publishes a height for ~88%
 * of Dubai's buildings, and the old pipeline wrote 3 m as if it were a
 * measurement. null means "unknown" — render it as such, never as a number.
 *
 * osmId is the SOURCE feature id — the same id the map reports for the
 * building under the cursor — so a click resolves to its row BY ID instead of
 * by nearest-centroid guessing.
 */
export type BuildingTuple = [
  number,
  number | null,
  number,
  number,
  number,
  string?,
  string?,
  number?,
  number?,
  string?,
  number?
];

/** one building's 3D model document (Amjad 2026-07-16): the yellow halo
 *  envelope (footprint parts +3 m per side) with the extrusion heights.
 *  Stored per gId in geo_building_model — the SINGLE source of truth both
 *  the dashboard and the home map render from (Amjad: "wire it from the database"). */
export interface BuildingModelDoc {
  geometry: GeoJSON.FeatureCollection;
  topHeight: number;
  baseHeight: number;
}

export interface BuildingLite {
  gId: string;
  name: string;
  height: number;
  lng: number;
  lat: number;
  areaCode: string;
  category: string;
}

/** [rId, name, hwIdx, lng, lat] per area */
export type RoadTuple = [number, string, number, number, number];

/** rId → [hwIdx, [[[lng,lat],…],…]] */
export type RoadsGeom = Record<string, [number, [number, number][][]]>;

export interface RoadMeta {
  ref?: string;
  oneway?: string;
  maxspeed?: number;
  length_m?: number;
  width_m?: number;
  fclass?: string;
  [k: string]: unknown;
}

/** metres by hwIdx 0 (motorway) … 13 (service) — legacy HW_DEFAULT_WIDTH */
export const HW_DEFAULT_WIDTH = [
  24, 12, 20, 10, 16, 8, 13, 7, 10, 6, 7, 6, 6, 5,
];

/** Dubai community polygon feature props (geo/communities.json — legacy
 *  DUBAI_COMMUNITIES_GEOJSON verbatim): n name, a arabic, c commNum, s sector. */
export interface CommunityProps {
  n: string;
  a?: string;
  c: number;
  s: number;
}

export interface CommunityFeature {
  type: 'Feature';
  properties: CommunityProps;
  geometry: {
    type: 'Polygon' | 'MultiPolygon';
    coordinates: number[][][] | number[][][][];
  };
}

/** One node of THE canonical areas tree (Amjad 2026-07-16: the areas table
 *  is the single source of truth for the hierarchy — Sector → District group
 *  → Community, three levels where groups exist. NEVER derive an ad-hoc
 *  areas tree; consume GeoIndexService.areaTree()). Leaves carry the
 *  community code in `value`; folders have `children`. */
export interface AreaTreeNode {
  label: string;
  value?: string;
  children?: AreaTreeNode[];
}

/** The 9 official Dubai sectors (commNum // 100) — legacy SECTOR_INFO verbatim.
 *  nameAr added 2026-07-16 (Amjad) — Arabic labels for the areas tab; the home
 *  map still reads only name/color so this is additive. */
export const SECTOR_INFO: Record<
  number,
  { name: string; nameAr: string; color: string }
> = {
  1: { name: 'Deira', nameAr: 'ديرة', color: '#EF4444' },
  2: { name: 'Eastern Dubai', nameAr: 'شرق دبي', color: '#F59E0B' },
  3: { name: 'Coastal / Jumeirah', nameAr: 'الساحل / جميرا', color: '#06B6D4' },
  4: {
    name: 'Ras Al Khor / Warqa',
    nameAr: 'رأس الخور / الورقاء',
    color: '#8B5CF6',
  },
  5: {
    name: 'Jebel Ali / Far West',
    nameAr: 'جبل علي / الغرب',
    color: '#EC4899',
  },
  6: {
    name: 'Central / Nad Al Sheba',
    nameAr: 'الوسط / ند الشبا',
    color: '#10B981',
  },
  7: { name: 'Al Awir / Far East', nameAr: 'العوير / الشرق', color: '#3B82F6' },
  8: { name: 'Lehbab / Rowaiyah', nameAr: 'لهباب / الرويّة', color: '#A855F7' },
  9: { name: 'Southern Dubai', nameAr: 'جنوب دبي', color: '#F97316' },
};
