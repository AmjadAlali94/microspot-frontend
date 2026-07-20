// libs/micropolis/src/lib/modules/dashboard/core/dash-cats.ts
// Legacy DASH_CATS registry (legacy dashboard.js 14-27) — keys, groups and
// the outdoor catIdx VERBATIM. Labels resolve through the DASHBOARD vocab so
// the sidebar is bilingual. Dot colours come from the design-system layer
// palette (DESIGN-SYSTEM.md §4) — style left legacy parity per CLAUDE.md §10.
// One addition vs legacy: Detection Log (a new-system dashboard feature kept
// by Amjad's earlier decision) lives in the Database group.
import { LAYER_COLORS } from '../../../config/color-palette.constants';

export type DashGroup = 'devices' | 'db' | 'mapdata';

export interface DashCat {
  /** route segment under /dashboard (legacy hash sub) */
  key: string;
  labelKey: string;
  /** sidebar icon tint (design-system layer palette §4) */
  color: string;
  /** canonical icon name (ui-icon registry — Amjad 2026-07-16: icons
   *  replaced the sidebar dots) */
  icon: string;
  group: DashGroup;
  /** outdoor category filter for cat0..cat6 */
  catIdx?: number;
}

export const DASH_CATS: DashCat[] = [
  {
    key: 'cameras',
    icon: 'camera',
    labelKey: 'DASHBOARD.CAMERAS',
    color: LAYER_COLORS.cameras,
    group: 'devices',
  },
  // the dummy YouTube fleet, database-backed (Amjad 2026-07-14)
  {
    key: 'fake-cameras',
    icon: 'camera',
    labelKey: 'DASHBOARD.FAKE_CAMERAS',
    color: LAYER_COLORS.fakeCameras,
    group: 'devices',
  },
  {
    key: 'people',
    icon: 'people',
    labelKey: 'DASHBOARD.PEOPLE',
    color: LAYER_COLORS.people,
    group: 'db',
  },
  {
    key: 'recordings',
    icon: 'recordings',
    labelKey: 'DASHBOARD.RECORDINGS',
    color: LAYER_COLORS.recordings,
    group: 'db',
  },
  {
    key: 'detection-log',
    icon: 'log',
    labelKey: 'DASHBOARD.DETECTION_LOG',
    color: LAYER_COLORS.detections,
    group: 'db',
  },
  {
    key: 'areas',
    icon: 'areas',
    labelKey: 'DASHBOARD.AREAS',
    color: LAYER_COLORS.areas,
    group: 'mapdata',
  },
  {
    key: 'buildings',
    icon: 'building',
    labelKey: 'DASHBOARD.BUILDINGS',
    color: LAYER_COLORS.buildings,
    group: 'mapdata',
  },
  {
    key: 'roads',
    icon: 'road',
    labelKey: 'DASHBOARD.ROADS',
    color: LAYER_COLORS.roads,
    group: 'mapdata',
  },
  {
    key: 'cat0',
    icon: 'park',
    labelKey: 'DASHBOARD.PARKS',
    color: LAYER_COLORS.cat0,
    group: 'mapdata',
    catIdx: 0,
  },
  {
    key: 'cat1',
    icon: 'playground',
    labelKey: 'DASHBOARD.PLAYGROUNDS',
    color: LAYER_COLORS.cat1,
    group: 'mapdata',
    catIdx: 1,
  },
  {
    key: 'cat2',
    icon: 'sport',
    labelKey: 'DASHBOARD.SPORTS',
    color: LAYER_COLORS.cat2,
    group: 'mapdata',
    catIdx: 2,
  },
  {
    key: 'cat3',
    icon: 'beach',
    labelKey: 'DASHBOARD.BEACHES',
    color: LAYER_COLORS.cat3,
    group: 'mapdata',
    catIdx: 3,
  },
  {
    key: 'cat4',
    icon: 'plaza',
    labelKey: 'DASHBOARD.PLAZAS',
    color: LAYER_COLORS.cat4,
    group: 'mapdata',
    catIdx: 4,
  },
  {
    key: 'cat5',
    icon: 'parking',
    labelKey: 'DASHBOARD.PARKING',
    color: LAYER_COLORS.cat5,
    group: 'mapdata',
    catIdx: 5,
  },
  {
    key: 'cat6',
    icon: 'leisure',
    labelKey: 'DASHBOARD.LEISURE',
    color: LAYER_COLORS.cat6,
    group: 'mapdata',
    catIdx: 6,
  },
];

export const DASH_GROUP_LABEL_KEYS: Record<DashGroup, string> = {
  devices: 'DASHBOARD.GROUP_DEVICES',
  db: 'DASHBOARD.GROUP_DATABASE',
  mapdata: 'DASHBOARD.GROUP_MAP_DATA',
};

export function dashCatByKey(key: string): DashCat | undefined {
  return DASH_CATS.find((c) => c.key === key);
}
