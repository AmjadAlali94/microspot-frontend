// View models for the cameras-table screen — the Angular port of the legacy
// dashboard.js cameras pane (collectAllCameras enrichment + groupRec render
// list, v815 multi-level grouping).
import { CameraRecord } from '../../../camera-wizard/core/models/camera.model';

export type StreamKind = 'rtsp' | 'youtube' | 'none';

/** One enriched camera (legacy collectAllCameras output + display extras). */
export interface CamRow {
  cam: CameraRecord;
  isRoad: boolean;
  name: string;
  /** Building name (indoor) or road name (road cameras). */
  placeName: string;
  areaCode: string;
  areaLabel: string;
  floorLabel: string; // '' for road cameras
  /** «building · floor» or «road · area» single place line. */
  place: string;
  streamKind: StreamKind;
  haystack: string; // lowercase search string (name/place/road/area/floor)
}

/** Canonical hierarchy order (legacy CAM_GROUP_ORDER, v1 subset). */
export const GROUP_ORDER = ['area', 'type', 'building', 'floor'] as const;
export type GroupLevel = (typeof GROUP_ORDER)[number];

/** Menu rows (legacy CAM_GROUP_LEVELS icons). */
export const GROUP_LEVELS: {
  key: GroupLevel;
  labelKey: string;
  icon: string;
}[] = [
  { key: 'area', labelKey: 'CAMERAS_TABLE.LEVEL_AREA', icon: 'ti-map-pin' },
  { key: 'type', labelKey: 'CAMERAS_TABLE.LEVEL_TYPE', icon: 'ti-category' },
  {
    key: 'building',
    labelKey: 'CAMERAS_TABLE.LEVEL_BUILDING',
    icon: 'ti-building',
  },
  { key: 'floor', labelKey: 'CAMERAS_TABLE.LEVEL_FLOOR', icon: 'ti-stairs' },
];

/** Default ticked levels — legacy _camGroupSel default. */
export const GROUP_DEFAULT: GroupLevel[] = ['area', 'building', 'floor'];

/** Flat render list entry: a collapsible folder row or a camera row. */
export interface RenderEntry {
  kind: 'group' | 'cam';
  depth: number;
  // group
  key?: string;
  label?: string;
  count?: number;
  open?: boolean;
  // cam
  row?: CamRow;
}
