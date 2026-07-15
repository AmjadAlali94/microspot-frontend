import { Inject, Injectable, Injector } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable, Subject, Subscription, catchError, interval, map, of, switchMap } from 'rxjs';
import { TableService } from '../../../shared-module/services/table.service';
import { TableHTTPService } from '../../../shared-module/services/http-services/table-http.service';
import { API_SERVICE_CONFIG } from '../../../shared-module/services/http-services/api-service.service';
import { IApiServiceConfig } from '../../../shared-module/models/interfaces/i-api-service-config.interface';
import { ITableState, TableResponseModel } from '../../../shared-module/models/crud-table-model';
import { EngineDiscoveryService } from '../../../shared-module/services/engine-discovery.service';
import { RecordingModel, StorageStatsModel } from '../models/recording.model';

export type EngineErrorKind = 'legacy' | 'offline' | null;

@Injectable({ providedIn: 'root' })
export class RecordingsService extends TableService<RecordingModel> {
  API_URL = `${this.config.apiUrl}/recordings/list`;

  private _stats$ = new BehaviorSubject<StorageStatsModel | null>(null);
  private _errKind$ = new BehaviorSubject<EngineErrorKind>(null);
  /** camera filter — CLIENT-side, no refetch (legacy parity) */
  cam = '';
  /** bulk-delete selection; reset on route entry, survives repaints */
  sel = new Set<number>();
  /** false until the FIRST list response — drives the '…Loading' placeholder */
  loaded = false;
  private statsLegacy = false;
  private autoSub: Subscription | null = null;
  private req$ = new Subject<boolean>();
  private statsReq$ = new Subject<void>();

  get stats$(): Observable<StorageStatsModel | null> { return this._stats$.asObservable(); }
  get stats(): StorageStatsModel | null { return this._stats$.value; }
  get errKind$(): Observable<EngineErrorKind> { return this._errKind$.asObservable(); }
  get errKind(): EngineErrorKind { return this._errKind$.value; }

  constructor(
    @Inject(HttpClient) http: HttpClient,
    @Inject(TableHTTPService) protected tablehttpservice: TableHTTPService<RecordingModel>,
    injector: Injector,
    @Inject(API_SERVICE_CONFIG) config: IApiServiceConfig,
    private discovery: EngineDiscoveryService,
  ) {
    super(http, tablehttpservice, injector, config);
    this.discovery.base$.subscribe((b) => { this.API_URL = `${b}/recordings/list`; });
    // switchMap single-flight (D1): replaces the legacy s.loading guard that
    // silently swallowed overlapping refresh clicks.
    this.req$.pipe(
      switchMap((append) => this.find(this._tableState$.value).pipe(map((res) => ({ res, append })))),
    ).subscribe(({ res }) => {
      this.loaded = true;
      this.setItems(res.items || []);
      this.patchStateWithoutFetch({
        paginator: this._tableState$.value.paginator.recalculatePaginator(res.total || 0),
      });
    });
    // stats are single-flight too — a slow response can't land out of order
    this.statsReq$.pipe(
      switchMap(() => this.http.get<StorageStatsModel>(this.discovery.url('/storage/stats')).pipe(
        catchError((err) => {
          if (err && err.status === 404) {
            this.statsLegacy = true;
            this._errKind$.next('legacy');
          }
          return of(null);
        }),
      )),
    ).subscribe((st) => {
      // legacy parity (D3): keep last-good stats through errors
      if (st && st.ok !== false) {
        this.statsLegacy = false;
        this._stats$.next(st);
      }
    });
  }

  override find(_: ITableState): Observable<TableResponseModel<RecordingModel>> {
    this._errorMessage.next('');
    return this.http.get<any>(this.API_URL).pipe(
      map((j) => {
        if (!j || !('items' in j)) {
          this._errKind$.next('legacy');
          return this.lastGood();               // keep the list (legacy parity)
        }
        // a stats-side 404 keeps the screen in 'restart needed' (legacy checked both)
        this._errKind$.next(this.statsLegacy ? 'legacy' : null);
        const items = (j.items as any[]).map((it) => ({ ...it, id: it.rec_id })) as RecordingModel[];
        return { items, total: items.length };
      }),
      catchError((err) => {
        // legacy rules: 404 = engine predates storage management (v1040);
        // 'legacy' is STICKY over later transport failures (the restart window)
        const kind = (err && err.status === 404) ? 'legacy'
          : (this.errKind === 'legacy' ? 'legacy' : 'offline');
        this._errKind$.next(kind);
        this._errorMessage.next(String(err?.message || err));
        this.discovery.resolve().catch(() => undefined);
        return of(this.lastGood());              // keep the list (legacy parity)
      }),
    );
  }

  override fetch() { this.req$.next(false); }

  /** list + stats together — the legacy recRefresh shape */
  refresh() {
    this.fetch();
    this.fetchStats();
  }

  fetchStats() { this.statsReq$.next(); }

  private lastGood() {
    return { items: this.items, total: this.items.length };
  }

  /** 15s auto-refresh — self-stopped by the component on route exit */
  startAuto() {
    this.stopAuto();
    this.autoSub = interval(15000).subscribe(() => this.refresh());
  }
  stopAuto() {
    if (this.autoSub) { this.autoSub.unsubscribe(); this.autoSub = null; }
  }

  deleteRecordings(ids: number[]): Observable<{ ok: boolean; deleted?: number; freed?: number; error?: string } | null> {
    return this.http.post<any>(this.discovery.url('/recordings/delete'), { ids }).pipe(
      // preserve the engine's error body (HttpClient throws on non-2xx);
      // null stays 'transport failure' for the unreachable message
      catchError((err) => of(err && err.status && err.error
        ? { ok: false, error: (err.error && err.error.error) || undefined }
        : null)),
    );
  }

  /** null = transport failure; {legacy:true} = engine predates the endpoint (404) */
  clearAll(): Observable<{ ok: boolean; legacy?: boolean } | null> {
    return this.http.post<any>(this.discovery.url('/recordings/clear'), {}).pipe(
      map(() => ({ ok: true })),
      catchError((err) => of(err && err.status === 404 ? { ok: false, legacy: true } : null)),
    );
  }

  cleanThumbs(): Observable<{ ok: boolean; removed?: number; freed?: number; error?: string; legacy?: boolean } | null> {
    return this.http.post<any>(this.discovery.url('/storage/thumbs/clean'), {}).pipe(
      catchError((err) => of(err && err.status === 404 ? { ok: false, legacy: true } as any : null)),
    );
  }

  thumbUrl(recId: number): string {
    return this.discovery.url(`/recordings/thumb/${recId}`);
  }

  /** rows after the client-side camera filter */
  get visible(): RecordingModel[] {
    return this.cam ? this.items.filter((i) => i.camera_id === this.cam) : this.items;
  }

  get cameraOptions(): string[] {
    return [...new Set(this.items.map((i) => i.camera_id).filter(Boolean))].sort();
  }
}
