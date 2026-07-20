// libs/micropolis/src/lib/modules/auth/services/boot-status.service.ts
// Live readings for the boot/ignition tiles. All HTTP stays here (§5.4 — no
// component ever calls HttpClient directly); the engine base URL comes from
// the shared EngineDiscoveryService probe chain (override → apiUrl → 8766 → 8765).
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { catchError, firstValueFrom, of, timeout } from 'rxjs';
import { EngineDiscoveryService } from '../../shared-module/services/engine-discovery.service';

export interface WarmupItem {
  name?: string;
  state?: 'ok' | 'loading' | 'pending' | 'failed' | 'skipped' | string;
}
export interface WarmupSnapshot {
  items?: WarmupItem[];
}
export interface RegistryStatsSnapshot {
  entities?: { person?: number; vehicle?: number };
}
export interface RecordingsStatsSnapshot {
  clips?: number;
  mb?: number;
}
export interface EngineStatusSnapshot {
  workers?: { alive?: boolean }[];
}
export interface CamerasStateSnapshot {
  ok?: boolean;
  cameras?: Record<string, unknown>;
}

@Injectable({ providedIn: 'root' })
export class BootStatusService {
  /** Boot is a single sequential pass — tiles that share an endpoint
   *  (Core+AI → /warmup, DB+Video → /recordings/stats, DB+Identity →
   *  /registry/stats, Core+Maps → /cameras/state) reuse one response. */
  private cache = new Map<string, unknown>();

  constructor(
    private http: HttpClient,
    private engine: EngineDiscoveryService
  ) {}

  /** Re-probes the engine candidates once, then answers "is it reachable?". */
  async discover(): Promise<boolean> {
    this.cache.clear();
    await this.engine.resolve(true);
    const cfg = await this.fetchJson('/config');
    if (cfg !== null) this.cache.set('/config', cfg);
    return cfg !== null;
  }

  warmup(fresh = false): Promise<WarmupSnapshot | null> {
    return this.read<WarmupSnapshot>('/warmup', fresh);
  }
  config(): Promise<Record<string, unknown> | null> {
    return this.read('/config');
  }
  engineStatus(): Promise<EngineStatusSnapshot | null> {
    return this.read<EngineStatusSnapshot>('/status');
  }
  recordingsStats(): Promise<RecordingsStatsSnapshot | null> {
    // the engine scans the whole recordings folder for this one (22k+ clips
    // ≈ 2.4s measured) — the default 2.5s deadline flakes the DB/Video tiles,
    // so this endpoint alone gets a wider window
    return this.read<RecordingsStatsSnapshot>('/recordings/stats', false, 8000);
  }
  registryStats(): Promise<RegistryStatsSnapshot | null> {
    return this.read<RegistryStatsSnapshot>('/registry/stats');
  }
  camerasState(): Promise<CamerasStateSnapshot | null> {
    return this.read<CamerasStateSnapshot>('/cameras/state');
  }

  private async read<T>(
    path: string,
    fresh = false,
    ms = 2500
  ): Promise<T | null> {
    if (!fresh && this.cache.has(path)) return this.cache.get(path) as T;
    const value = await this.fetchJson(path, ms);
    this.cache.set(path, value);
    return value as T | null;
  }

  private fetchJson(path: string, ms = 2500): Promise<unknown | null> {
    return firstValueFrom(
      this.http.get(this.engine.url(path)).pipe(
        timeout(ms),
        catchError(() => of(null))
      )
    );
  }
}
