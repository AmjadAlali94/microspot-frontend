import { BaseModel } from '../../../shared-module/models/base.model';

// One row of GET /recordings/list. Timestamps epoch SECONDS.
// end_at NULL = OPEN segment (still being recorded — v1111 live-edge indexing).
// The engine purges clips older than ~2 days on its own; the 15s auto-refresh
// absorbs the shrinking list.
export interface RecordingModel extends BaseModel {
  rec_id: number;
  camera_id: string;
  start_at: number;
  end_at: number | null;
  size: number;
  exists: boolean;
  fps: number | null;
}

// GET /storage/stats — bytes everywhere. The 20 GB amber threshold is a
// FRONTEND rule (legacy renderRecStats).
export interface StorageStatsModel {
  ok?: boolean;
  disk?: { free: number; total: number };
  recordings?: { clips: number; bytes: number };
  thumbs?: { files: number; bytes: number };
  databases?: { registry: number; faces: number };
}

export const DISK_WARN_BYTES = 21474836480; // 20 GB
