// libs/micropolis/src/lib/modules/map/core/models/map-tree.model.ts
// Types for the cameras-drawer tree + group-by (sub-run 1b) and the map's
// selection model. Verbatim-shaped from map-main.js _ctCams / _CT_LEVEL_DEFS.

export type CamType = 'in' | 'st' | 'out';

/** One flattened camera record for the drawer tree + search. */
export interface TreeCamRecord {
  id: string;
  type: CamType;
  name: string;
  areaCode: string;
  areaName: string;
  /** street cams */
  rId?: string;
  roadName?: string;
  lng?: number;
  lat?: number;
  /** indoor cams */
  gId?: string;
  bName?: string;
  bLng?: number | null;
  bLat?: number | null;
  floor?: number;
  /** prebuilt lowercase search haystack */
  q?: string;
  /** dummy fleet (v1105): frontend-only, engine-blind */
  dummy?: boolean;
  stream?: string;
  /** outdoor venue cams */
  vIdx?: number;
  cat?: number;
  venue?: string;
}

export type GroupLevel =
  | 'sector'
  | 'district'
  | 'area'
  | 'type'
  | 'building'
  | 'floor';

export const GROUP_LEVELS: GroupLevel[] = [
  'sector',
  'district',
  'area',
  'type',
  'building',
  'floor',
];

export const GROUP_LEVEL_META: Record<
  GroupLevel,
  { label: string; icon: string }
> = {
  sector: { label: 'Sector', icon: 'ti-map' },
  district: { label: 'District', icon: 'ti-folders' },
  area: { label: 'Area', icon: 'ti-map-2' },
  type: { label: 'Type', icon: 'ti-category-2' },
  building: { label: 'Building / Road', icon: 'ti-building-skyscraper' },
  floor: { label: 'Floor', icon: 'ti-stack-2' },
};

/** A rendered tree node (folder or camera-leaf), prepared in TS. */
export interface TreeNode {
  kind: 'folder' | 'cam';
  key: string;
  label: string;
  depth: number;
  /** folder */
  icon?: string;
  count?: number;
  open?: boolean;
  children?: TreeNode[];
  /** action descriptor for a row click (folder rows act; chevron folds) */
  action?: TreeRowAction | null;
  /** cam leaf */
  cam?: TreeCamRecord;
  sub?: string;
}

export type TreeRowAction =
  | { kind: 'sector'; sectorId: string }
  | { kind: 'grp'; sectorId: string; base: string }
  | { kind: 'area'; areaCode: string }
  | { kind: 'building'; gId: string }
  | { kind: 'road'; rId: string; lng: number; lat: number; areaCode: string }
  | { kind: 'place'; lng: number; lat: number };

/** Search result section. */
export interface SearchSection {
  title: string;
  count: number | null;
  loading?: boolean;
  rows: SearchRow[];
}

export interface SearchRow {
  label: string;
  icon: string;
  /** camera rows: building · floor / road name (legacy _ctCamRow withSub) */
  sub?: string;
  action:
    | { kind: 'area'; areaCode: string }
    | { kind: 'building'; gId: string }
    | { kind: 'cam'; cam: TreeCamRecord }
    | { kind: 'road'; rId: string; lng: number; lat: number; areaCode: string }
    | { kind: 'place'; lng: number; lat: number };
}
