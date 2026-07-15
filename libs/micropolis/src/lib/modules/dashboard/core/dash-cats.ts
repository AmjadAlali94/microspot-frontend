// libs/micropolis/src/lib/modules/dashboard/core/dash-cats.ts
// Legacy DASH_CATS registry (legacy dashboard.js 14-27) — keys, dot colors,
// groups and the outdoor catIdx VERBATIM. Labels resolve through the
// DASHBOARD vocab so the sidebar is bilingual.
// One addition vs legacy: Detection Log (a new-system dashboard feature kept
// by Amjad's earlier decision) lives in the Database group.
export type DashGroup = 'devices' | 'db' | 'mapdata';

export interface DashCat {
  /** route segment under /dashboard (legacy hash sub) */
  key: string;
  labelKey: string;
  /** sidebar dot color (legacy verbatim) */
  color: string;
  group: DashGroup;
  /** outdoor category filter for cat0..cat6 */
  catIdx?: number;
}

export const DASH_CATS: DashCat[] = [
  {
    key: 'cameras',
    labelKey: 'DASHBOARD.CAMERAS',
    color: '#F20F66',
    group: 'devices',
  },
  // the dummy YouTube fleet, database-backed (Amjad 2026-07-14)
  {
    key: 'fake-cameras',
    labelKey: 'DASHBOARD.FAKE_CAMERAS',
    color: '#E879F9',
    group: 'devices',
  },
  {
    key: 'people',
    labelKey: 'DASHBOARD.PEOPLE',
    color: '#3D75F4',
    group: 'db',
  },
  {
    key: 'recordings',
    labelKey: 'DASHBOARD.RECORDINGS',
    color: '#FFD60A',
    group: 'db',
  },
  {
    key: 'detection-log',
    labelKey: 'DASHBOARD.DETECTION_LOG',
    color: '#8B5CF6',
    group: 'db',
  },
  {
    key: 'buildings',
    labelKey: 'DASHBOARD.BUILDINGS',
    color: '#10B981',
    group: 'mapdata',
  },
  {
    key: 'roads',
    labelKey: 'DASHBOARD.ROADS',
    color: '#F59E0B',
    group: 'mapdata',
  },
  {
    key: 'cat0',
    labelKey: 'DASHBOARD.PARKS',
    color: '#10B981',
    group: 'mapdata',
    catIdx: 0,
  },
  {
    key: 'cat1',
    labelKey: 'DASHBOARD.PLAYGROUNDS',
    color: '#84CC16',
    group: 'mapdata',
    catIdx: 1,
  },
  {
    key: 'cat2',
    labelKey: 'DASHBOARD.SPORTS',
    color: '#F97316',
    group: 'mapdata',
    catIdx: 2,
  },
  {
    key: 'cat3',
    labelKey: 'DASHBOARD.BEACHES',
    color: '#EAB308',
    group: 'mapdata',
    catIdx: 3,
  },
  {
    key: 'cat4',
    labelKey: 'DASHBOARD.PLAZAS',
    color: '#A78BFA',
    group: 'mapdata',
    catIdx: 4,
  },
  {
    key: 'cat5',
    labelKey: 'DASHBOARD.PARKING',
    color: '#3B82F6',
    group: 'mapdata',
    catIdx: 5,
  },
  {
    key: 'cat6',
    labelKey: 'DASHBOARD.LEISURE',
    color: '#94A3B8',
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
