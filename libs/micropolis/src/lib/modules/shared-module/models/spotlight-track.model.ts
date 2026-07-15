// libs/micropolis/src/lib/modules/shared-module/models/spotlight-track.model.ts
// /recordings/track/<rec_id> — TWO response shapes (see detection-log DECOMPOSITION §5):
// with ?gid= → { track } (one person, merge-aliases applied); without → { tracks }.
// Box tuples are [t, x1, y1, x2, y2] in clip pixel space (w×h).
export type SpotlightBox = [number, number, number, number, number];

export interface SpotlightTrackModel {
  ok: boolean;
  w?: number;
  h?: number;
  track?: SpotlightBox[];
  tracks?: SpotlightBox[][];
}

export interface RecordingAtModel {
  ok: boolean;
  rec_id?: number;
  /** video-relative seconds — seek target for <video>.currentTime */
  offset?: number;
}
