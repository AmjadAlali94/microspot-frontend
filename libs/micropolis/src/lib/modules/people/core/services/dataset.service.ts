import { Inject, Injectable, Injector } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable, Subject, Subscription, catchError, interval, map, of, switchMap } from 'rxjs';
import { TableService } from '../../../shared-module/services/table.service';
import { TableHTTPService } from '../../../shared-module/services/http-services/table-http.service';
import { API_SERVICE_CONFIG } from '../../../shared-module/services/http-services/api-service.service';
import { IApiServiceConfig } from '../../../shared-module/models/interfaces/i-api-service-config.interface';
import { ITableState, TableResponseModel } from '../../../shared-module/models/crud-table-model';
import { EngineDiscoveryService } from '../../../shared-module/services/engine-discovery.service';
import { DatasetMeta, DatasetPersonModel, PendingReview, TrainStatus } from '../models/dataset.model';

@Injectable({ providedIn: 'root' })
export class DatasetService extends TableService<DatasetPersonModel> {
  API_URL = `${this.config.apiUrl}/dataset/people/detail`;

  meta: DatasetMeta = {};
  /** engine predates /dataset/people/detail — names-only reduced mode */
  legacy = false;
  loaded = false;
  search = '';
  sel: string | null = null;                       // selected person (folder name)
  private _err$ = new BehaviorSubject<'offline' | null>(null);
  private _train$ = new BehaviorSubject<TrainStatus | null>(null);
  private req$ = new Subject<void>();
  private autoSub: Subscription | null = null;
  private pollSub: Subscription | null = null;
  private dsNames: string[] | null = null;

  get err$(): Observable<'offline' | null> { return this._err$.asObservable(); }
  get err(): 'offline' | null { return this._err$.value; }
  get train$(): Observable<TrainStatus | null> { return this._train$.asObservable(); }
  get train(): TrainStatus | null { return this._train$.value; }

  constructor(
    @Inject(HttpClient) http: HttpClient,
    @Inject(TableHTTPService) protected tablehttpservice: TableHTTPService<DatasetPersonModel>,
    injector: Injector,
    @Inject(API_SERVICE_CONFIG) config: IApiServiceConfig,
    private discovery: EngineDiscoveryService,
  ) {
    super(http, tablehttpservice, injector, config);
    this.discovery.base$.subscribe((b) => { this.API_URL = `${b}/dataset/people/detail`; });
    this.req$.pipe(
      switchMap(() => this.find(this._tableState$.value)),
    ).subscribe((res) => {
      this.loaded = true;
      this.setItems(res.items || []);
      this.patchStateWithoutFetch({
        paginator: this._tableState$.value.paginator.recalculatePaginator(res.total || 0),
      });
    });
  }

  override find(_: ITableState): Observable<TableResponseModel<DatasetPersonModel>> {
    return this.http.get<any>(this.API_URL).pipe(
      switchMap((j) => {
        this.legacy = false;
        this._err$.next(null);
        this.meta = {
          model_people: j.model_people, model_prints: j.model_prints, has_model: j.has_model,
          pending_photos: j.pending_photos, pending_people: j.pending_people,
          pending_removed: j.pending_removed, active_model: j.active_model,
          available_models: j.available_models,
        };
        const items = ((j.people || []) as any[]).map((p) => ({ ...p, id: p.name })) as DatasetPersonModel[];
        return of({ items, total: items.length });
      }),
      catchError((err) => {
        if (err && err.status === 404) {
          // pre-detail engine → names-only fallback (legacy reduced mode)
          return this.http.get<any>(this.discovery.url('/dataset/people')).pipe(
            map((j2) => {
              this.legacy = true;
              this.meta = {};
              this._err$.next(null);
              const items = (((j2 && j2.names) || []) as string[]).map((n) => ({
                id: n, name: n, display: n, photos: null, faceprints: null,
                enrolled: null, new_photos: null,
              })) as DatasetPersonModel[];
              return { items, total: items.length };
            }),
            catchError(() => { this._err$.next('offline'); return of(this.lastGood()); }),
          );
        }
        this._err$.next('offline');
        this.discovery.resolve().catch(() => undefined);
        return of(this.lastGood());
      }),
    );
  }

  override fetch() { this.req$.next(); }

  private lastGood() { return { items: this.items, total: this.items.length }; }

  get filtered(): DatasetPersonModel[] {
    const q = this.search.toLowerCase();
    if (!q) return this.items;
    return this.items.filter((c) =>
      (c.name || '').toLowerCase().includes(q) || (c.display || '').toLowerCase().includes(q));
  }

  get selected(): DatasetPersonModel | null {
    return this.sel ? (this.items.find((x) => x.name === this.sel) || null) : null;
  }

  photoUrl(name: string, i: number): string {
    return this.discovery.url(`/dataset/photo?name=${encodeURIComponent(name)}&i=${i}`);
  }

  /** 15s auto-refresh (Known tab active only — component gates) */
  startAuto() {
    this.stopAuto();
    this.autoSub = interval(15000).subscribe(() => this.fetch());
  }
  stopAuto() {
    if (this.autoSub) { this.autoSub.unsubscribe(); this.autoSub = null; }
  }

  /** surface a non-2xx JSON body (engine error detail) instead of null */
  private static body(err: any): any | null {
    return (err && err.status && err.error && typeof err.error === 'object') ? err.error : null;
  }

  upload(name: string, files: FileList): Observable<{ ok: boolean; person?: string; error?: string; legacy?: boolean } | null> {
    const fd = new FormData();
    fd.append('name', name);
    Array.from(files).forEach((f) => fd.append('photos', f));
    return this.http.post<any>(this.discovery.url('/dataset/upload'), fd).pipe(
      catchError((err) => of(err && err.status === 404
        ? { ok: false, legacy: true } as any
        : DatasetService.body(err))),
    );
  }

  deletePhoto(name: string, i: number): Observable<{ ok: boolean; error?: string } | null> {
    return this.http.post<any>(this.discovery.url('/dataset/photo/delete'), { name, i }).pipe(
      catchError((err) => of(DatasetService.body(err))),
    );
  }

  pending(): Observable<PendingReview | null> {
    return this.http.get<PendingReview>(this.discovery.url('/dataset/pending')).pipe(
      catchError(() => of(null)),
    );
  }

  /** POST /dataset/train (optional model switch) — arms the status poll itself
   *  on success, so callers can't re-arm it after the screen is destroyed */
  trainStart(model?: string): Observable<{ error?: string } | null> {
    return this.http.post<any>(this.discovery.url('/dataset/train'), model ? { model } : {}).pipe(
      map((j) => {
        if (!(j && j.error)) this.trainPoll(false);
        return j;
      }),
      catchError((err) => of(DatasetService.body(err))),
    );
  }

  /** 1.5s status poll with an IMMEDIATE first tick (legacy pplTrainPoll).
   *  quiet=true just probes for an in-flight run on pane entry. */
  trainPoll(quiet = false) {
    this.stopPoll();
    let wasRunning = false;
    const tick = () => {
      this.http.get<TrainStatus>(this.discovery.url('/dataset/train/status')).pipe(
        catchError(() => of(null)),
      ).subscribe((st) => {
        this._train$.next(st);
        if (st && st.running) { wasRunning = true; return; }
        this.stopPoll();
        if (wasRunning || (st && st.done && !quiet)) this.fetch();   // enrolled flags changed
      });
    };
    this.pollSub = interval(1500).subscribe(tick);
    tick();
  }
  stopPoll() {
    if (this.pollSub) { this.pollSub.unsubscribe(); this.pollSub = null; }
  }

  /** dataset display names for the naming datalist (cached per session) */
  names(): Observable<string[]> {
    if (this.dsNames) return of(this.dsNames);
    return this.http.get<any>(this.API_URL).pipe(
      map((j) => (((j && j.people) || []) as any[]).map((p) => p.display || p.name).filter(Boolean) as string[]),
      catchError(() => this.http.get<any>(this.discovery.url('/dataset/people')).pipe(
        map((j2) => ((j2 && j2.names) || []) as string[]),
        catchError(() => of([] as string[])),
      )),
      map((names: string[]) => {
        this.dsNames = names.sort((a: string, b: string) => a.localeCompare(b));
        return this.dsNames;
      }),
    );
  }
}
