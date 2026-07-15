// libs/micropolis/src/lib/modules/shared-module/services/engine-discovery.service.ts
import { Inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, firstValueFrom, timeout } from 'rxjs';
import { API_SERVICE_CONFIG } from './http-services/api-service.service';
import { IApiServiceConfig } from '../models/interfaces/i-api-service-config.interface';

const LS_KEY = 'microspot_rtsp_proxy_url';

/**
 * Single source of truth for the engine base URL.
 * Replaces three duplicated legacy copies (detections.js proxy(),
 * dashboard.js and map-main.js discovery). Resolution order:
 * localStorage override → configured apiUrl → localhost probe fallbacks.
 */
@Injectable({ providedIn: 'root' })
export class EngineDiscoveryService {
  private _base$: BehaviorSubject<string>;
  private probing = false;

  constructor(
    @Inject(API_SERVICE_CONFIG) private config: IApiServiceConfig,
    private http: HttpClient,
  ) {
    const override = (typeof localStorage !== 'undefined' && localStorage.getItem(LS_KEY)) || '';
    this._base$ = new BehaviorSubject<string>(override.replace(/\/$/, '') || this.config.apiUrl);
  }

  get base(): string { return this._base$.value; }
  get base$() { return this._base$.asObservable(); }

  url(path: string): string {
    return `${this.base}${path.startsWith('/') ? '' : '/'}${path}`;
  }

  /** Called by services after a failed fetch — re-probes candidates once. */
  async resolve(force = false): Promise<string> {
    if (this.probing) return this.base;
    if (!force && (await this.alive(this.base))) return this.base;
    this.probing = true;
    try {
      const override = (typeof localStorage !== 'undefined' && localStorage.getItem(LS_KEY)) || '';
      const candidates = [
        override.replace(/\/$/, ''),
        this.config.apiUrl,
        'http://localhost:8766',
        'http://localhost:8765',
      ].filter((c, i, a) => c && a.indexOf(c) === i);
      for (const c of candidates) {
        if (await this.alive(c)) {
          if (c !== this.base) this._base$.next(c);
          return c;
        }
      }
      return this.base;
    } finally {
      this.probing = false;
    }
  }

  private async alive(base: string): Promise<boolean> {
    try {
      await firstValueFrom(this.http.get(`${base}/config`).pipe(timeout(1500)));
      return true;
    } catch {
      return false;
    }
  }
}
