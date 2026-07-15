import { BaseModel } from '../../../shared-module/models/base.model';

// One card of GET /cards?type=person (the live entity registry).
// identity_status: 'confirmed' → Approved · 'probable' → Recognized (auto) · else Unknown.
export interface IdentityCardModel extends BaseModel {
  global_id: string;
  identity_name: string | null;
  identity_status: string | null;   // engine may send 'unknown' etc. — only confirmed/probable are semantic
  visit_count: number;
  face_prints: number;
  first_seen: number | null;
  last_seen: number | null;
  last_camera: string | null;
  live: boolean;
  upper_color: string | null;
  lower_color: string | null;
  confirm_locked?: 0 | 1;
}

export type IdnStatusKey = 'approved' | 'recognized' | 'unknown';

export function idnStatus(c: IdentityCardModel): [IdnStatusKey, string] {
  if (c.identity_status === 'confirmed') return ['approved', 'Approved'];
  if (c.identity_status === 'probable') return ['recognized', 'Recognized'];
  return ['unknown', 'Unknown'];
}

// GET /matches/review/cards — pending body-similarity merge proposals
export interface MatchSide {
  global_id: string;
  identity_name: string | null;
  last_camera: string | null;
  last_seen: number | null;
}
export interface MatchProposalModel {
  match_id: number;
  confidence: number;
  reason: string | null;
  entity_type?: string;
  a: MatchSide;
  b: MatchSide;
}

// GET /entities/<gid>/appearances — the tracking log
export interface AppearanceLogModel {
  appearance_id: number;
  camera_id: string | null;
  entered_at: number;
  exited_at: number | null;
  duration_sec: number | null;
  active: boolean;
  upper_color: string | null;
  lower_color: string | null;
  has_thumb: boolean;
}
