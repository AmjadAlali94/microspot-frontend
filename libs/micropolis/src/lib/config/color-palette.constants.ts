// libs/micropolis/src/lib/config/color-palette.constants.ts
// Data-visualization palettes (DESIGN-SYSTEM.md §4) — the ONE TypeScript
// source for vehicle + map/sidebar layer colours. Never duplicate these
// values in other TS files or SCSS.

/** Detected-vehicle colour swatches (§4 vehicle palette). */
export const VEHICLE_COLORS = {
  black: '#111111',
  white: '#D9D9D9',
  gray: '#808080',
  red: '#C81E1E',
  green: '#28A03C',
  blue: '#2850C8',
  yellow: '#E6DC32',
  orange: '#E68C28',
  purple: '#823CAA',
  pink: '#E682B4',
  brown: '#785032',
  beige: '#D2BE96',
} as const;

/** Map + sidebar layer colours (§4). cat0–cat6 = outdoor categories. */
export const LAYER_COLORS = {
  cameras: '#B8763A',
  buildings: '#B8763A', // spec: Cameras/Buildings share one layer colour
  fakeCameras: '#8A6E9E',
  people: '#3E7CB1',
  recordings: '#A3543F',
  detections: '#2F8F5B',
  roads: '#6E7D8C',
  areas: '#4E7C9E', // Dubai areas (sectors → communities) sidebar dot
  cat0: '#5E8C5A',
  cat1: '#C2884B',
  cat2: '#4E8F86',
  cat3: '#C2A24B',
  cat4: '#96694F',
  cat5: '#7C7264',
  cat6: '#8F5526',
} as const;

export type VehicleColorKey = keyof typeof VEHICLE_COLORS;
export type LayerColorKey = keyof typeof LAYER_COLORS;
