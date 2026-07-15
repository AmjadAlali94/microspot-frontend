/* Wire contract with the engine's camera registry (/cameras/state).
   Key names are the ENGINE's config names — do not rename (DECOMPOSITION §2/§3). */

export interface CameraAi {
  // boolean features (per-camera; registered cameras NEVER inherit controller globals)
  people: boolean;
  person_colors: boolean;
  face: boolean;
  vehicles: boolean;
  vehicle_colors: boolean;
  lpr: boolean;
  recording: boolean;
  body_reid: boolean;
  col_pose: boolean;
  col_sam: boolean;
  vehicle_fine: boolean;
  // numeric tuning
  face_thresh: number;
  face_hz: number;
  face_det: number;
  person_conf: number;
  conf: number; // clothing confidence (legacy generic name — keep)
  vehicle_conf: number;
  vehicle_min_area: number;
  // allow-list; a full list means "all classes"
  vehicle_classes: string[];
}

/** Slider metadata — mirrors legacy _CAM_AI_SLIDERS + the markup's ranges. */
export interface AiSliderDef {
  key: keyof CameraAi;
  min: number;
  max: number;
  step: number;
  dflt: number;
  fmt: (v: number) => string;
}

export const CAM_AI_SLIDERS: AiSliderDef[] = [
  {
    key: 'face_thresh',
    min: 0.2,
    max: 0.75,
    step: 0.01,
    dflt: 0.45,
    fmt: (v) => v.toFixed(2),
  },
  {
    key: 'face_hz',
    min: 2,
    max: 15,
    step: 1,
    dflt: 8,
    fmt: (v) => Math.round(v) + '/s',
  },
  {
    key: 'face_det',
    min: 640,
    max: 1920,
    step: 320,
    dflt: 1920,
    fmt: (v) => Math.round(v) + 'px',
  },
  {
    key: 'person_conf',
    min: 0.1,
    max: 0.9,
    step: 0.05,
    dflt: 0.35,
    fmt: (v) => v.toFixed(2),
  },
  {
    key: 'conf',
    min: 0.05,
    max: 0.9,
    step: 0.05,
    dflt: 0.25,
    fmt: (v) => v.toFixed(2),
  },
  {
    key: 'vehicle_conf',
    min: 0.25,
    max: 0.9,
    step: 0.05,
    dflt: 0.45,
    fmt: (v) => v.toFixed(2),
  },
  {
    key: 'vehicle_min_area',
    min: 0,
    max: 0.05,
    step: 0.001,
    dflt: 0.005,
    fmt: (v) => (v * 100).toFixed(1) + '%',
  },
];

export const CAM_AI_TOGGLES = [
  'people',
  'person_colors',
  'face',
  'vehicles',
  'vehicle_colors',
  'lpr',
  'recording',
  'body_reid',
  'col_pose',
  'col_sam',
  'vehicle_fine',
] as const;

/** No global config key — records saved before v1035/v1037 lack the key and are treated ON. */
export const CAM_AI_DEFAULT_ON = [
  'people',
  'person_colors',
  'vehicle_colors',
] as const;

export const CAM_AI_VCLASSES = ['Car', 'Motorcycle', 'Bus', 'Truck'];

/** Legacy _camAiSeed semantics: seed a full dict from a saved ai (or null = new camera).
    New cameras take MICROSPOT's fixed defaults — never the controller globals (v1043). */
export function seedCameraAi(
  ai: Partial<CameraAi> | null | undefined
): CameraAi {
  const a: Record<string, unknown> =
    ai && typeof ai === 'object' ? (ai as Record<string, unknown>) : {};
  const out = {} as Record<string, unknown>;
  for (const k of CAM_AI_TOGGLES) {
    out[k] = (CAM_AI_DEFAULT_ON as readonly string[]).includes(k)
      ? a[k] === undefined
        ? true
        : !!a[k]
      : !!a[k];
  }
  for (const s of CAM_AI_SLIDERS) {
    const v = parseFloat(String(a[s.key]));
    out[s.key] = a[s.key] != null && !isNaN(v) ? v : s.dflt;
  }
  out['vehicle_classes'] = Array.isArray(a['vehicle_classes'])
    ? (a['vehicle_classes'] as string[]).slice()
    : CAM_AI_VCLASSES.slice();
  return out as unknown as CameraAi;
}

/** One camera record in the flat store (microspot_cameras / server `cameras` doc). */
export interface CameraRecord {
  id: string;
  uid: string; // stable identity 'mscam-…' — recordings/appearances key on it
  kind?: string; // 'road' for road cameras; absent for the indoor mirror
  name: string;
  // road cameras
  rId?: string | null;
  lng?: number;
  lat?: number;
  areaCode?: string;
  roadName?: string;
  createdAt?: number;
  // indoor mirror (derived from plans)
  gId?: string;
  floor?: number;
  idxInFloor?: number;
  x?: number;
  y?: number;
  // shared optics + stream
  rotation: number;
  tilt: number;
  fov: number;
  fovV: number;
  range: number;
  rtsp?: string | null;
  codec?: string | null;
  ai: CameraAi | null;
}

/** A floor-plan element (plans doc) — opaque to us except camera fields. */
export interface PlanElement {
  type: string; // 'camera' | 'wall' | 'room' | …
  uid?: string;
  name?: string;
  x?: number;
  y?: number;
  rotation?: number;
  fov?: number;
  fovV?: number;
  range?: number;
  tilt?: number;
  rtsp?: string;
  codec?: string;
  ai?: CameraAi | null;
  [k: string]: unknown;
}

export type BuildingPlans = Record<string, PlanElement[]>; // floorKey → elements
export type PlansDoc = Record<string, BuildingPlans>; // gId → floors

export interface CamerasStateResponse {
  ok: boolean;
  exists: boolean;
  version: number;
  cameras: Record<string, CameraRecord>;
  plans: PlansDoc;
}

/** Values collected by the camera drawer on save (legacy onSave contract). */
export interface DrawerSaveValues {
  name: string;
  rotation: number;
  fov: number;
  fovV: number;
  range: number;
  tilt: number;
  rtsp: string;
  codec: string;
  ai: CameraAi;
}

/* ── datasets (public/geo/*.json) — types moved to shared-module (map D5),
      re-exported here so existing wizard imports stay untouched ── */

export { HW_DEFAULT_WIDTH } from '../../../shared-module/models/geo.model';
export type {
  BuildingTuple,
  BuildingLite,
  RoadTuple,
  RoadsGeom,
  RoadMeta,
} from '../../../shared-module/models/geo.model';
