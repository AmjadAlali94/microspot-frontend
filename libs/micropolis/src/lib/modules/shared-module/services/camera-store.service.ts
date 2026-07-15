import { Injectable, Injector } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { EngineDiscoveryService } from './engine-discovery.service';
import {
  CameraRecord,
  CamerasStateResponse,
  PlansDoc,
  BuildingPlans,
  PlanElement,
  DrawerSaveValues,
} from '../../camera-wizard/core/models/camera.model';

const CAMERA_STORE_KEY = 'microspot_cameras'; // legacy localStorage mirror keys kept
const PLANS_KEY = 'microspot_dash_bld_plans';

export type CamSyncStatus = 'pending' | 'synced' | 'offline';

/**
 * Server-backed camera registry — the Angular port of the legacy `_CAMSYNC`
 * block + store helpers (dash-building3d.js v1011/v1050). Shared infrastructure:
 * the camera wizard writes through it now; the map feature consumes it later.
 *
 * Behaviour kept 1:1: server wins on boot (retry ~2 min while the engine
 * boots), every write mirrors to localStorage AND pushes to the engine after
 * an 800 ms debounce (silenced during a pull so nothing echoes back), road
 * cameras live natively in the flat store while indoor cameras are a derived
 * mirror of the plans document (uid-stamped, ai self-healed — v1050).
 */
@Injectable({ providedIn: 'root' })
export class CameraStoreService {
  private discovery: EngineDiscoveryService;

  private cameras: Record<string, CameraRecord> = {};
  private plans: PlansDoc = {};

  private pushTimer: ReturnType<typeof setTimeout> | null = null;
  private pushing = false;
  private pending = false;
  private silence = false;
  private booted = false;

  readonly status$ = new BehaviorSubject<CamSyncStatus>('pending');
  readonly changed$ = new BehaviorSubject<number>(0); // bumps on every local write / pull

  constructor(injector: Injector) {
    this.discovery = injector.get(EngineDiscoveryService);
    this.readMirror();
  }

  /* ── reads ── */

  list(): CameraRecord[] {
    return Object.values(this.cameras);
  }
  get(cid: string): CameraRecord | undefined {
    return this.cameras[cid];
  }
  getPlans(): PlansDoc {
    return this.plans;
  }

  // ── home-plans provider (legacy _dmEnsurePlansWrap seam) ──────────────────
  // The dummy-fleet feature registers a synthetic-plans provider here so the
  // home surfaces (building panel / 3D stage / «Look inside») can show floors +
  // cameras for a tower that has no drawn plan — WITHOUT the synthetic data
  // ever entering the store, the sync, or the editor. Real plans always win.
  private homePlansProvider:
    | ((gId: string, real: BuildingPlans) => BuildingPlans)
    | null = null;

  setHomePlansProvider(
    fn: ((gId: string, real: BuildingPlans) => BuildingPlans) | null
  ): void {
    this.homePlansProvider = fn;
  }

  /** Plans for one building AS THE HOME SURFACES SEE THEM (real + synthetic).
   *  The editor never calls this — it reads getPlans() (real only). */
  getHomePlans(gId: string): BuildingPlans {
    const real = this.plans[String(gId)] || {};
    return this.homePlansProvider
      ? this.homePlansProvider(String(gId), real)
      : real;
  }
  get count(): number {
    return Object.keys(this.cameras).length;
  }

  newUid(): string {
    return (
      'mscam-' +
      Date.now().toString(36) +
      '-' +
      Math.random().toString(36).slice(2, 7)
    );
  }

  /* ── boot pull (server wins; retries while the engine boots — v1084) ── */

  async boot(): Promise<void> {
    if (this.booted) return;
    this.booted = true;
    let dbTried = false;
    for (let i = 0; i < 40; i++) {
      if (await this.pullOnce()) {
        this.status$.next('synced');
        return;
      }
      if (!dbTried) {
        // engine asleep — the DATABASE mirror carries the durable copy of
        // cameras + plans (walls) while we keep retrying the engine
        dbTried = true;
        await this.pullDbMirror();
      }
      await this.discovery.resolve(true); // engine may still be starting — rediscover
      await new Promise((r) => setTimeout(r, 3000));
    }
    this.status$.next('offline');
  }

  /** Durable DB copy of the registry document (walls/plans + cameras) —
   *  written through on every save; read here when the engine is down. */
  private async pullDbMirror(): Promise<void> {
    try {
      const r = await fetch('/api/v1/plans/mirror');
      if (!r.ok) return;
      const j = (await r.json().catch(() => null)) as {
        exists?: boolean;
        cameras?: Record<string, CameraRecord>;
        plans?: PlansDoc;
      } | null;
      if (!j || !j.exists) return;
      this.silence = true;
      try {
        this.cameras = j.cameras || {};
        this.plans = j.plans || {};
        this.writeMirror();
      } finally {
        this.silence = false;
      }
      this.changed$.next(this.changed$.value + 1);
    } catch {
      /* backend down too — the localStorage mirror still holds */
    }
  }

  /** External re-pull hook (legacy window._camSyncPull). */
  async pullOnce(): Promise<boolean> {
    try {
      const r = await fetch(this.discovery.url('/cameras/state'));
      const j = (await r
        .json()
        .catch(() => null)) as CamerasStateResponse | null;
      if (!j || !j.ok) return false;
      if (j.exists) {
        // server is the source of truth — replace the local copies wholesale
        this.silence = true;
        try {
          this.cameras = j.cameras || {};
          this.plans = j.plans || {};
          this.writeMirror();
        } finally {
          this.silence = false;
        }
        this.changed$.next(this.changed$.value + 1);
      } else if (this.count || Object.keys(this.plans).length) {
        // brand-new server file + this browser has cameras → one-time migration
        void this.pushNow();
      }
      return true;
    } catch {
      return false;
    }
  }

  /* ── writes (every mutation lands here) ── */

  /** New road camera — legacy _wizSaveRoadCamera verbatim (id/uid scheme, field set). */
  saveRoadCamera(
    placed: {
      rId: string | null;
      lng: number;
      lat: number;
      areaCode: string;
      roadName: string;
    },
    vals: DrawerSaveValues
  ): boolean {
    try {
      let n = 0;
      const base = 'roadcam_' + (placed.rId || 'x') + '_';
      while (this.cameras[base + n]) n++;
      const id = base + n;
      this.cameras[id] = {
        id,
        uid: this.newUid(),
        kind: 'road',
        rId: placed.rId != null ? String(placed.rId) : null,
        name: vals.name || 'Road camera',
        lng: placed.lng,
        lat: placed.lat,
        rotation: vals.rotation || 0,
        tilt: vals.tilt || 0,
        fov: vals.fov || 90,
        fovV: vals.fovV || 60,
        range: vals.range || 12,
        areaCode: placed.areaCode || '',
        roadName: placed.roadName || '',
        rtsp: vals.rtsp || '',
        codec: vals.codec || '',
        ai: vals.ai || null,
        createdAt: Date.now(),
      };
      this.commit();
      return true;
    } catch {
      return false;
    }
  }

  /** Edit an existing road camera in place (legacy _editRoadCamera save half). */
  updateRoadCamera(cid: string, vals: DrawerSaveValues): boolean {
    const c = this.cameras[cid];
    if (!c) return false;
    c.name = vals.name || c.name || 'Road camera';
    c.rotation = vals.rotation || 0;
    c.fov = vals.fov || 90;
    c.fovV = vals.fovV || 60;
    c.range = vals.range || 12;
    c.tilt = vals.tilt || 0;
    if (vals.rtsp) c.rtsp = vals.rtsp;
    if (vals.codec) c.codec = vals.codec;
    if (vals.ai) c.ai = vals.ai;
    this.commit();
    return true;
  }

  /**
   * Edit an indoor camera's plan element — resolved BY UID first (D4: the
   * legacy positional guard could silently write onto the wrong camera),
   * positional (gId/floor/idx) only as fallback for uid-less legacy elements.
   */
  updateIndoorCamera(cam: CameraRecord, vals: DrawerSaveValues): boolean {
    const gId = String(cam.gId ?? '');
    const floors = this.plans[gId];
    if (!floors) return false;
    let el: PlanElement | undefined;
    if (cam.uid) {
      for (const fk of Object.keys(floors)) {
        el = (floors[fk] || []).find(
          (e) => e && e.type === 'camera' && e.uid === cam.uid
        );
        if (el) break;
      }
    }
    if (!el) {
      const arr = floors[String(cam.floor)] || [];
      const byIdx = arr[cam.idxInFloor ?? -1];
      if (byIdx && byIdx.type === 'camera') el = byIdx;
    }
    if (!el) return false;
    el.name = vals.name || el.name || 'Camera';
    el.rotation = vals.rotation || 0;
    el.fov = vals.fov || 90;
    el.fovV = vals.fovV || 60;
    el.range =
      vals.range != null ? vals.range : el.range != null ? el.range : 5;
    el.tilt = vals.tilt || 0;
    if (vals.rtsp) el.rtsp = vals.rtsp;
    if (vals.codec) el.codec = vals.codec;
    if (vals.ai) el.ai = vals.ai;
    this.rebuildFromPlans();
    return true;
  }

  deleteCamera(cid: string): boolean {
    const c = this.cameras[cid];
    if (
      c &&
      String(c.kind || '')
        .toLowerCase()
        .includes('road')
    ) {
      delete this.cameras[cid];
      this.commit();
      return true;
    }
    if (c && c.gId != null) {
      const floors = this.plans[String(c.gId)];
      const arr = floors && floors[String(c.floor)];
      if (arr && c.uid) {
        const i = arr.findIndex(
          (e) => e && e.type === 'camera' && e.uid === c.uid
        );
        if (i >= 0) {
          arr.splice(i, 1);
          this.rebuildFromPlans();
          return true;
        }
      }
    }
    delete this.cameras[cid];
    this.commit();
    return true;
  }

  /**
   * Legacy rebuildCameraStoreFromPlans verbatim semantics: the flat store's
   * indoor half becomes an exact mirror of the plans (positional ids), uids
   * are stamped INTO plan elements, ai recovers by uid → positional → null
   * and self-heals back into the element (v1050), road cameras carry over.
   */
  rebuildFromPlans(): void {
    const prev = this.cameras;
    const prevByUid: Record<string, CameraRecord> = {};
    for (const e of Object.values(prev)) if (e && e.uid) prevByUid[e.uid] = e;
    const next: Record<string, CameraRecord> = {};
    for (const gId of Object.keys(this.plans)) {
      const floors = this.plans[gId] || {};
      for (const fk of Object.keys(floors)) {
        const arr = floors[fk] || [];
        for (let i = 0; i < arr.length; i++) {
          const el = arr[i];
          if (!el || el.type !== 'camera') continue;
          if (!el.uid) el.uid = this.newUid();
          const id = 'cam_' + gId + '_' + fk + '_' + i;
          const ai =
            el.ai ||
            (prevByUid[el.uid] && prevByUid[el.uid].ai) ||
            (prev[id] && prev[id].ai) ||
            null;
          if (ai && !el.ai) el.ai = ai;
          next[id] = {
            id,
            uid: el.uid,
            gId: String(gId),
            floor: parseInt(fk, 10) || 1,
            idxInFloor: i,
            name: el.name || 'Camera',
            x: el.x,
            y: el.y,
            rotation: el.rotation || 0,
            fov: el.fov != null ? el.fov : 90,
            fovV: el.fovV != null ? el.fovV : 60,
            range: el.range != null ? el.range : 5,
            tilt: el.tilt != null ? el.tilt : 0,
            ai,
            rtsp: el.rtsp || null,
            codec: el.codec || null,
          };
        }
      }
    }
    for (const k of Object.keys(prev)) {
      const e = prev[k];
      if (
        e &&
        String(e.kind || '')
          .toLowerCase()
          .includes('road')
      )
        next[k] = e;
    }
    this.cameras = next;
    this.commit();
  }

  /* ── mirror + debounced push (legacy _camSyncPush 800 ms) ── */

  private commit(): void {
    this.writeMirror();
    this.changed$.next(this.changed$.value + 1);
    if (this.silence) return; // a server pull must not echo back
    if (this.pushTimer) clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => void this.pushNow(), 800);
  }

  private async pushNow(): Promise<void> {
    if (this.pushing) {
      this.pending = true;
      return;
    }
    this.pushing = true;
    const body = JSON.stringify({ cameras: this.cameras, plans: this.plans });
    // durable DATABASE copy (Amjad 2026-07-14: walls/floor plans must live
    // in the DB) — fire-and-forget; the engine push below stays untouched
    void fetch('/api/v1/plans/mirror', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body,
    }).catch(() => undefined);
    try {
      await fetch(this.discovery.url('/cameras/state'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });
    } catch {
      /* proxy not running → local-only, no loss */
    } finally {
      this.pushing = false;
      if (this.pending) {
        this.pending = false;
        this.commit();
      }
    }
  }

  private readMirror(): void {
    try {
      this.cameras = JSON.parse(localStorage.getItem(CAMERA_STORE_KEY) || '{}');
    } catch {
      this.cameras = {};
    }
    try {
      this.plans = JSON.parse(localStorage.getItem(PLANS_KEY) || '{}');
    } catch {
      this.plans = {};
    }
  }

  private writeMirror(): void {
    try {
      localStorage.setItem(CAMERA_STORE_KEY, JSON.stringify(this.cameras));
      localStorage.setItem(PLANS_KEY, JSON.stringify(this.plans));
    } catch {
      /* quota — server copy is the real store */
    }
  }
}
