// libs/micropolis/src/lib/modules/detection-log/core/services/tune.service.ts
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { catchError, firstValueFrom, of, timeout } from 'rxjs';
import { EngineDiscoveryService } from '../../../shared-module/services/engine-discovery.service';
import { TUNE_DEFAULTS, TuneSettingsModel } from '../models/tune-settings.model';

export interface TuneApplyResult {
  ok: boolean;
  /** what the engine actually accepted — trust this, not the request */
  applied?: Partial<TuneSettingsModel>;
  cameras?: number;
  plan_cameras?: number;
  /** engine predates /cameras/ai/broadcast */
  legacy?: boolean;
  error?: string;
}

@Injectable({ providedIn: 'root' })
export class TuneService {
  private seeded: TuneSettingsModel | null = null;

  constructor(private http: HttpClient, private discovery: EngineDiscoveryService) {}

  /** Seed sliders from the first registered camera's ai record, per-key fallback to defaults. */
  async seed(): Promise<TuneSettingsModel> {
    if (this.seeded) return this.seeded;
    try {
      const st: any = await firstValueFrom(
        this.http.get(this.discovery.url('/cameras/state')).pipe(timeout(4000)),
      );
      const cams = st && st.cameras ? Object.values(st.cameras) as any[] : [];
      const ai = (cams.find((c) => c && c.ai) || {}).ai || {};
      this.seeded = {
        person_conf: this.num(ai.person_conf, TUNE_DEFAULTS.person_conf),
        face_thresh: this.num(ai.face_thresh, TUNE_DEFAULTS.face_thresh),
        face_hz:     this.num(ai.face_hz, TUNE_DEFAULTS.face_hz),
        face_det:    this.num(ai.face_det, TUNE_DEFAULTS.face_det),
      };
    } catch {
      // do NOT cache the failure — the next popup open retries (legacy parity)
      return { ...TUNE_DEFAULTS };
    }
    return this.seeded || { ...TUNE_DEFAULTS };
  }

  /** POST /cameras/ai/broadcast — applies to ALL cameras, live (no engine restart). */
  async apply(values: TuneSettingsModel): Promise<TuneApplyResult> {
    try {
      const r: any = await firstValueFrom(
        this.http.post(this.discovery.url('/cameras/ai/broadcast'), values).pipe(
          timeout(6000),
          catchError((err) => of({
            ok: false,
            legacy: err?.status === 404,
            error: (!err || !err.status) ? 'unreachable' : String(err?.message || err),
          })),
        ),
      );
      if (r && r.ok) {
        this.seeded = { ...(this.seeded || TUNE_DEFAULTS), ...(r.applied || {}) };
        this.cameraStoreResync();
      }
      return r as TuneApplyResult;
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  }

  /** Legacy hook: window._camSyncPull kept the browser camera store in sync after a
   *  broadcast. Becomes a CameraSyncService call when the map feature migrates. */
  private cameraStoreResync() {
    try {
      const w = window as any;
      if (typeof w._camSyncPull === 'function') w._camSyncPull();
    } catch { /* optional dependency */ }
  }

  private num(v: any, dflt: number): number {
    if (v == null) return dflt;          // Number(null) is 0 — must not seed 0
    const n = Number(v);
    return Number.isFinite(n) ? n : dflt;
  }
}
