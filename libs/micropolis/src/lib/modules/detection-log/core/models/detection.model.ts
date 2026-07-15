// libs/micropolis/src/lib/modules/detection-log/core/models/detection.model.ts
import { BaseModel } from '../../../shared-module/models/base.model';

// One row of GET /detections/log. ALL timestamps are epoch SECONDS (×1000 for Date).
// Entity fields are null on orphan rows (LEFT JOIN, global_id NULL) — and
// visit_count is 0 there: the UI floors it to 1 (service does this on ingest).
export interface DetectionModel extends BaseModel {
  appearance_id: number;
  global_id: string | null;
  camera_id: string;
  entered_at: number;
  exited_at: number | null;
  entity_type: 'person' | 'vehicle' | null;
  identity_name: string | null;
  identity_status: string | null;
  upper_color: string | null;
  lower_color: string | null;
  vehicle_type: string | null;
  vehicle_color: string | null;
  plate_number: string | null;
  face_score: number | null;
  visit_count: number;
  cam_count: number;
  first_seen: number | null;
  last_seen: number | null;
  active: boolean;
  has_thumb: boolean;
}

export interface DetectionCameraModel {
  camera_id: string;
  label: string;
  /** worker id when the camera is running RIGHT NOW (→ /feed/<wid>); null = offline */
  live_wid: string | null;
  n: number;
  last: number;
}

export type DetectionRangeKey =
  | 'today'
  | 'yesterday'
  | '7d'
  | '30d'
  | 'all'
  | 'custom';

// Server-side sort of /detections/log. Older engines ignore the param (harmless).
export type DetectionSortKey = 'newest' | 'live' | 'known' | 'visits';

/** cycle order + vocab suffix (DETECTION_LOG.SORT_LBL.<suffix>) for the toolbar pill */
export const DETECTION_SORTS: ReadonlyArray<
  readonly [DetectionSortKey, string]
> = [
  ['newest', 'NEWEST'],
  ['live', 'LIVE'],
  ['known', 'KNOWN'],
  ['visits', 'VISITS'],
];

// The feature's filter slice (lives in TableService state.filter).
export interface DetectionFilter {
  type: '' | 'person' | 'vehicle';
  q: string;
  upper: string[];
  lower: string[];
  vcolors: string[];
  vtypes: string[];
  cams: string[];
  range: DetectionRangeKey;
  from: number | null;
  to: number | null;
  sort: DetectionSortKey;
}

export function emptyDetectionFilter(): DetectionFilter {
  return {
    type: '',
    q: '',
    upper: [],
    lower: [],
    vcolors: [],
    vtypes: [],
    cams: [],
    range: 'today',
    from: null,
    to: null,
    sort: 'newest',
  };
}

export const VEHICLE_TYPES: ReadonlyArray<readonly [string, string]> = [
  ['Car', 'ti-car'],
  ['Motorcycle', 'ti-motorbike'],
  ['Bus', 'ti-bus'],
  ['Truck', 'ti-truck'],
];
