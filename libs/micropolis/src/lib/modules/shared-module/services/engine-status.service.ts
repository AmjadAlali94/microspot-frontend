// libs/micropolis/src/lib/modules/shared-module/services/engine-status.service.ts
// Polls the engine /status endpoint while a consumer is active (route mounted
// + tab visible) and exposes: reachability, engine version, and a live
// worker-by-stream-URL map. Folds the legacy _cfLiveTick poll + _cfVersionCheck
// (map-main.js 8277-8366). Read-only — never POSTs.
import { Injectable, Injector } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { EngineDiscoveryService } from './engine-discovery.service';

export interface EngineWorker {
  id: string;
  url: string;
  alive: boolean;
  status: string;
  fps: number;
}

export interface EngineStatus {
  reachable: boolean;
  version: string | null;
  /** stream URL → live? (alive && (status live|connected || fps>0)) */
  liveByUrl: Record<string, boolean>;
}

const IDLE: EngineStatus = { reachable: false, version: null, liveByUrl: {} };

@Injectable({ providedIn: 'root' })
export class EngineStatusService {
  private discovery: EngineDiscoveryService;
  private timer: ReturnType<typeof setInterval> | null = null;
  private consumers = 0;

  readonly status$ = new BehaviorSubject<EngineStatus>(IDLE);

  constructor(injector: Injector) {
    this.discovery = injector.get(EngineDiscoveryService);
  }

  /** Legacy _cfLiveTick rule: YouTube cameras stream straight from YouTube —
   *  no engine worker exists, they count as live on their own. Consumers of
   *  liveByUrl must route through this instead of the raw map. */
  isLiveUrl(url: string | null | undefined): boolean {
    const u = String(url || '');
    if (/youtu\.?be/i.test(u)) return true;
    return !!this.status$.value.liveByUrl[u];
  }

  /** A screen calls this on init; the returned handle stops its share. */
  start(intervalMs = 5000): () => void {
    this.consumers++;
    if (this.timer === null) {
      void this.tick();
      this.timer = setInterval(() => void this.tick(), intervalMs);
    }
    let stopped = false;
    return () => {
      if (stopped) return;
      stopped = true;
      this.consumers = Math.max(0, this.consumers - 1);
      if (this.consumers === 0 && this.timer !== null) {
        clearInterval(this.timer);
        this.timer = null;
        this.status$.next(IDLE);
      }
    };
  }

  private async tick(): Promise<void> {
    if (typeof document !== 'undefined' && document.hidden) return; // legacy visibility gate
    let base = this.discovery.base;
    try {
      let res = await fetch(base + '/status', { cache: 'no-store' });
      if (!res.ok) {
        base = await this.discovery.resolve(true);
        res = await fetch(base + '/status', { cache: 'no-store' });
      }
      const j = await res.json();
      const liveByUrl: Record<string, boolean> = {};
      for (const w of (j && j.workers) || []) {
        const on = !!(
          w.alive &&
          (/live|connected/i.test(String(w.status || '')) || (w.fps || 0) > 0)
        );
        if (w.url) liveByUrl[w.url] = on || !!liveByUrl[w.url];
      }
      this.status$.next({
        reachable: true,
        version: (j && j.version) || null,
        liveByUrl,
      });
    } catch {
      // engine gone → mark unreachable and re-probe base for the next tick
      this.status$.next({ ...IDLE, reachable: false });
      void this.discovery.resolve(true);
    }
  }
}
