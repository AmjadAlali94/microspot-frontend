// libs/micropolis/src/lib/modules/shared-module/models/geo.model.ts
// Geo dataset types (public/geo/*.json — shapes verbatim from the legacy
// data/*.js globals). Moved here from camera-wizard/core/models/camera.model.ts
// when the map feature became a second consumer (map DECOMPOSITION D5);
// camera.model.ts re-exports them so wizard imports stay untouched.

/** [gId, maxH(m), partCount, lng, lat, name?, category?, landmark?] */
export type BuildingTuple = [
  number,
  number,
  number,
  number,
  number,
  string?,
  string?,
  number?
];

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

/** The 9 official Dubai sectors (commNum // 100) — legacy SECTOR_INFO verbatim. */
export const SECTOR_INFO: Record<number, { name: string; color: string }> = {
  1: { name: 'Deira', color: '#EF4444' },
  2: { name: 'Eastern Dubai', color: '#F59E0B' },
  3: { name: 'Coastal / Jumeirah', color: '#06B6D4' },
  4: { name: 'Ras Al Khor / Warqa', color: '#8B5CF6' },
  5: { name: 'Jebel Ali / Far West', color: '#EC4899' },
  6: { name: 'Central / Nad Al Sheba', color: '#10B981' },
  7: { name: 'Al Awir / Far East', color: '#3B82F6' },
  8: { name: 'Lehbab / Rowaiyah', color: '#A855F7' },
  9: { name: 'Southern Dubai', color: '#F97316' },
};
