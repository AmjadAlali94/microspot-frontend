// libs/micropolis/src/lib/modules/detection-log/core/models/tune-settings.model.ts
// POST /cameras/ai/broadcast whitelist subset the Tune panel drives.
export interface TuneSettingsModel {
  person_conf: number;
  face_thresh: number;
  face_hz: number;
  face_det: number;
}

// Engine's Microspot defaults (matches _MS_CAM_DEFAULTS / DL_TUNE_DEFAULTS).
export const TUNE_DEFAULTS: TuneSettingsModel = {
  person_conf: 0.35,
  face_thresh: 0.45,
  face_hz: 8,
  face_det: 1920,
};

export interface TuneSliderSpec {
  key: keyof TuneSettingsModel;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
}

export const TUNE_SLIDERS: TuneSliderSpec[] = [
  { key: 'person_conf', min: 0.10, max: 0.90, step: 0.01, format: (v) => v.toFixed(2) },
  { key: 'face_thresh', min: 0.20, max: 0.75, step: 0.01, format: (v) => v.toFixed(2) },
  { key: 'face_hz',     min: 2,    max: 15,   step: 1,    format: (v) => `${Math.round(v)}/s` },
  { key: 'face_det',    min: 640,  max: 1920, step: 320,  format: (v) => `${Math.round(v)}px` },
];
