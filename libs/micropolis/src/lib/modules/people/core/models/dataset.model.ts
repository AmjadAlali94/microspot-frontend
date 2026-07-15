import { BaseModel } from '../../../shared-module/models/base.model';

// One row of GET /dataset/people/detail. On a pre-detail engine (404) the
// fallback /dataset/people yields names only — numeric fields stay null and
// the screen runs in `legacy` reduced mode.
export interface DatasetPersonModel extends BaseModel {
  name: string;                 // folder name (stable key)
  display: string | null;       // display name
  photos: number | null;
  faceprints: number | null;
  enrolled: boolean | null;     // in the current face model
  new_photos: number | null;    // waiting for the next training
}

export interface DatasetMeta {
  model_people?: number;
  model_prints?: number;
  has_model?: boolean;
  pending_photos?: number;
  pending_people?: number;
  pending_removed?: number;
  active_model?: string;
  available_models?: string[];
}

// GET /dataset/train/status
export interface TrainStatus {
  running?: boolean;
  done?: boolean;
  ok?: boolean;
  error?: string | null;
  people?: number;
  faceprints?: number;
  photos?: number;
  total_photos?: number;
  elapsed?: number;
}

// GET /dataset/pending — photo INDEXES the next training will learn.
// Index = position in the dataset folder ordering: deleting one photo SHIFTS
// every later index — always re-fetch after a delete.
export interface PendingReview {
  ok: boolean;
  total: number;
  people: { name: string; display: string; items: number[] }[];
}

export const MODEL_LABELS: Record<string, string> = {
  buffalo_l: 'Standard (buffalo_l)',
  antelopev2: 'High accuracy (antelopev2)',
};
