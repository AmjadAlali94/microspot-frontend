// libs/micropolis/src/lib/modules/detection-log/core/services/detection-log.service.ts
import { Inject, Injectable, Injector } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import {
  BehaviorSubject,
  Observable,
  Subject,
  Subscription,
  catchError,
  interval,
  map,
  of,
  switchMap,
} from 'rxjs';
import { TableService } from '../../../shared-module/services/table.service';
import { TableHTTPService } from '../../../shared-module/services/http-services/table-http.service';
import { API_SERVICE_CONFIG } from '../../../shared-module/services/http-services/api-service.service';
import { IApiServiceConfig } from '../../../shared-module/models/interfaces/i-api-service-config.interface';
import {
  ITableState,
  TableResponseModel,
} from '../../../shared-module/models/crud-table-model';
import { EngineDiscoveryService } from '../../../shared-module/services/engine-discovery.service';
import {
  DetectionCameraModel,
  DetectionFilter,
  DetectionModel,
  emptyDetectionFilter,
} from '../models/detection.model';

export const DETECTION_PAGE_SIZE = 60;
export type EngineErrorKind = 'legacy' | 'offline' | null;

@Injectable({ providedIn: 'root' })
export class DetectionLogService extends TableService<DetectionModel> {
  API_URL = `${this.config.apiUrl}/detections/log`;

  private _cameras$ = new BehaviorSubject<DetectionCameraModel[]>([]);
  private _errKind$ = new BehaviorSubject<EngineErrorKind>(null);
  private _liveMode$ = new BehaviorSubject<boolean>(true);
  private liveSub: Subscription | null = null;
  /** the player pauses live refresh while open (legacy parity) */
  playerOpen = false;

  get cameras$(): Observable<DetectionCameraModel[]> {
    return this._cameras$.asObservable();
  }
  get cameras(): DetectionCameraModel[] {
    return this._cameras$.value;
  }
  get errKind$(): Observable<EngineErrorKind> {
    return this._errKind$.asObservable();
  }
  get errKind(): EngineErrorKind {
    return this._errKind$.value;
  }
  get liveMode$(): Observable<boolean> {
    return this._liveMode$.asObservable();
  }
  get liveMode(): boolean {
    return this._liveMode$.value;
  }

  constructor(
    @Inject(HttpClient) http: HttpClient,
    @Inject(TableHTTPService)
    protected tablehttpservice: TableHTTPService<DetectionModel>,
    injector: Injector,
    @Inject(API_SERVICE_CONFIG) config: IApiServiceConfig,
    private discovery: EngineDiscoveryService
  ) {
    super(http, tablehttpservice, injector, config);
    this.patchStateWithoutFetch({ filter: emptyDetectionFilter() });
    this.paginator.length = DETECTION_PAGE_SIZE;
    this.discovery.base$.subscribe((b) => {
      this.API_URL = `${b}/detections/log`;
    });
    // D2 (approved): switchMap replaces the legacy queued-refresh bitmask — a
    // newer request cancels the in-flight one, so a slow live-poll response can
    // never overwrite the user's latest action (and load-more appends cancelled
    // by a filter reset never splice stale pages in).
    this.req$
      .pipe(
        switchMap((append) =>
          this.find(this._tableState$.value).pipe(
            map((res) => ({ res, append }))
          )
        )
      )
      .subscribe(({ res, append }) => {
        const items = res.items || [];
        this.setItems(append ? [...this.items, ...items] : items);
        this.patchStateWithoutFetch({
          paginator: this._tableState$.value.paginator.recalculatePaginator(
            res.total || 0
          ),
        });
      });
  }

  private req$ = new Subject<boolean>();

  /** single-flight override — see constructor pipeline */
  override fetch(append = false) {
    this.req$.next(append);
  }

  get detectionFilter(): DetectionFilter {
    return this.filter as DetectionFilter;
  }

  /** GET override of the POST default — the engine speaks query params (§8.2 note). */
  override find(
    tableState: ITableState
  ): Observable<TableResponseModel<DetectionModel>> {
    this._errorMessage.next('');
    const params = this.buildParams(tableState);
    return this.http.get<any>(this.API_URL, { params }).pipe(
      map((j) => {
        if (!j || !('items' in j)) {
          // engine reachable but pre-v1034 build (D6: bug-compatible legacy classification)
          this._errKind$.next('legacy');
          return { items: [], total: 0 };
        }
        this._errKind$.next(null);
        const items = (j.items as any[]).map((it) => ({
          ...it,
          id: it.appearance_id,
          visit_count: it.global_id ? it.visit_count || 1 : 1,
        })) as DetectionModel[];
        return { items, total: j.total ?? items.length };
      }),
      catchError((err) => {
        this._errKind$.next(err && err.status ? 'legacy' : 'offline');
        this._errorMessage.next(String(err?.message || err));
        this.discovery.resolve().catch(() => undefined);
        return of({ items: [], total: 0 });
      })
    );
  }

  private buildParams(tableState: ITableState): HttpParams {
    const f = (tableState.filter || emptyDetectionFilter()) as DetectionFilter;
    let p = new HttpParams()
      .set('limit', String(tableState.paginator.length || DETECTION_PAGE_SIZE))
      .set('offset', String(tableState.paginator.start || 0));
    if (f.type) p = p.set('type', f.type);
    const q = (f.q || '').trim();
    if (q) p = p.set('q', q);
    if (f.upper.length) p = p.set('ucolors', f.upper.join(','));
    if (f.lower.length) p = p.set('lcolors', f.lower.join(','));
    if (f.vcolors.length) p = p.set('vcolors', f.vcolors.join(','));
    if (f.vtypes.length) p = p.set('vtypes', f.vtypes.join(','));
    if (f.cams.length) p = p.set('cams', f.cams.join(','));
    // server-side sort — omitted for the default ('newest'), matching the other
    // params; a pre-sort engine simply ignores it
    if (f.sort && f.sort !== 'newest') p = p.set('sort', f.sort);
    const [from, to] = this.rangeBounds(f);
    if (from != null) p = p.set('from', String(from));
    if (to != null) p = p.set('to', String(to));
    return p;
  }

  /** epoch-seconds bounds from the range key (local midnights, legacy parity) */
  rangeBounds(f: DetectionFilter): [number | null, number | null] {
    const now = Date.now() / 1000;
    const midnight = () => {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      return d.getTime() / 1000;
    };
    switch (f.range) {
      case 'today':
        return [midnight(), null];
      case 'yesterday':
        return [midnight() - 86400, midnight()];
      case '7d':
        return [now - 7 * 86400, null];
      case '30d':
        return [now - 30 * 86400, null];
      case 'custom':
        return [f.from, f.to];
      default:
        return [null, null];
    }
  }

  patchFilter(patch: Partial<DetectionFilter>) {
    const next = { ...this.detectionFilter, ...patch };
    this.paginator.start = 0;
    this.patchState({ filter: next });
  }

  loadMore() {
    this.paginator.start =
      (this.paginator.start || 0) +
      (this.paginator.length || DETECTION_PAGE_SIZE);
    this.fetch(true);
  }

  get hasMore(): boolean {
    return this.items.length < (this.paginator.total || 0);
  }

  fetchCameras() {
    this.http
      .get<{ cameras: DetectionCameraModel[] }>(
        this.discovery.url('/detections/cameras')
      )
      .pipe(catchError(() => of(null)))
      .subscribe((r) => {
        // keep the last-known-good list on a transient failure (legacy parity)
        if (r && r.cameras) this._cameras$.next(r.cameras);
      });
  }

  setLiveMode(on: boolean) {
    this._liveMode$.next(on);
    // D4 fix: re-enabling Live refreshes immediately (legacy waited up to 4s)
    if (on && (this.paginator.start || 0) === 0) {
      this.fetch();
      this.fetchCameras();
    }
  }

  /** 4s live poll — gated exactly like the legacy startLive() tick */
  startLive() {
    this.stopLive();
    this.liveSub = interval(4000).subscribe(() => {
      if (!this.liveMode) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      if ((this.paginator.start || 0) > 0) return;
      if (this.playerOpen) return;
      this.fetch();
      this.fetchCameras();
    });
  }

  stopLive() {
    if (this.liveSub) {
      this.liveSub.unsubscribe();
      this.liveSub = null;
    }
  }
}
