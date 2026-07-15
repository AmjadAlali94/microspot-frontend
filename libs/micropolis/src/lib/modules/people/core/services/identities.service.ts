import { Inject, Injectable, Injector } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { TranslateService } from '@ngx-translate/core';
import {
  BehaviorSubject,
  Observable,
  Subject,
  Subscription,
  catchError,
  forkJoin,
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
  AppearanceLogModel,
  IdentityCardModel,
  MatchProposalModel,
} from '../models/identity.model';

export type IdnFilter = 'all' | 'named' | 'suggested' | 'unknown' | 'live';

@Injectable({ providedIn: 'root' })
export class IdentitiesService extends TableService<IdentityCardModel> {
  API_URL = `${this.config.apiUrl}/cards?type=person`;

  filterKind: IdnFilter = 'all';
  search = '';
  sel: string | null = null; // open tracking-log gid
  selApps: AppearanceLogModel[] | null = null; // null = loading
  loaded = false;
  /** transient status line above the table (approve / clear results) */
  strip = '';
  /** legacy parity: the approve strip offers an inline Retrain button */
  stripRetrain = false;
  private _review$ = new BehaviorSubject<MatchProposalModel[]>([]);
  private _err$ = new BehaviorSubject<'offline' | null>(null);
  private req$ = new Subject<void>();
  private autoSub: Subscription | null = null;
  /** auto-refresh pauses while a modal/player is open (legacy parity) */
  paused = false;

  get review$(): Observable<MatchProposalModel[]> {
    return this._review$.asObservable();
  }
  get review(): MatchProposalModel[] {
    return this._review$.value;
  }
  get err$(): Observable<'offline' | null> {
    return this._err$.asObservable();
  }
  get err(): 'offline' | null {
    return this._err$.value;
  }

  constructor(
    @Inject(HttpClient) http: HttpClient,
    @Inject(TableHTTPService)
    protected tablehttpservice: TableHTTPService<IdentityCardModel>,
    injector: Injector,
    @Inject(API_SERVICE_CONFIG) config: IApiServiceConfig,
    private discovery: EngineDiscoveryService,
    private translate: TranslateService
  ) {
    super(http, tablehttpservice, injector, config);
    this.discovery.base$.subscribe((b) => {
      this.API_URL = `${b}/cards?type=person`;
    });
    this.req$
      .pipe(switchMap(() => this.find(this._tableState$.value)))
      .subscribe((res) => {
        this.loaded = true;
        this.setItems(res.items || []);
        this.patchStateWithoutFetch({
          paginator: this._tableState$.value.paginator.recalculatePaginator(
            res.total || 0
          ),
        });
        if (this.sel) this.loadAppearances(); // keep the open tracking log fresh
      });
  }

  override find(
    _: ITableState
  ): Observable<TableResponseModel<IdentityCardModel>> {
    // cards + pending merge proposals together (legacy idnRefresh shape);
    // a review failure must not sink the cards
    return forkJoin({
      cards: this.http.get<any>(this.API_URL),
      review: this.http
        .get<any>(this.discovery.url('/matches/review/cards'))
        .pipe(catchError(() => of(null))),
    }).pipe(
      map(({ cards, review }) => {
        this._err$.next(null);
        const ms = ((review && review.matches) || []) as MatchProposalModel[];
        this._review$.next(
          ms.filter((m) => (m.entity_type || 'person') === 'person')
        );
        const items = (((cards && cards.cards) || []) as any[]).map((c) => ({
          ...c,
          id: c.global_id,
        })) as IdentityCardModel[];
        return { items, total: items.length };
      }),
      catchError(() => {
        this._err$.next('offline');
        this.discovery.resolve().catch(() => undefined);
        return of({ items: this.items, total: this.items.length }); // keep last-good
      })
    );
  }

  override fetch() {
    this.req$.next();
  }

  /** filtered + suggested pinned on top (legacy _idnFiltered) */
  get visible(): IdentityCardModel[] {
    const q = this.search.toLowerCase();
    const rows = this.items.filter((c) => {
      if (this.filterKind === 'named' && c.identity_status !== 'confirmed')
        return false;
      if (this.filterKind === 'suggested' && c.identity_status !== 'probable')
        return false;
      if (
        this.filterKind === 'unknown' &&
        (c.identity_status === 'confirmed' || c.identity_status === 'probable')
      )
        return false;
      if (this.filterKind === 'live' && !c.live) return false;
      if (
        q &&
        !(
          (c.identity_name || 'unknown').toLowerCase().includes(q) ||
          String(c.global_id || '')
            .toLowerCase()
            .includes(q)
        )
      )
        return false;
      return true;
    });
    return rows
      .filter((c) => c.identity_status === 'probable')
      .concat(rows.filter((c) => c.identity_status !== 'probable'));
  }

  get selectedCard(): IdentityCardModel | null {
    return this.sel
      ? this.items.find((x) => x.global_id === this.sel) || null
      : null;
  }

  thumbUrl(gid: string): string {
    return this.discovery.url(`/entities/${encodeURIComponent(gid)}/thumb`);
  }
  appearanceThumbUrl(appearanceId: number): string {
    return this.discovery.url(`/appearance/${appearanceId}/thumb`);
  }

  openDetail(gid: string) {
    this.sel = gid;
    this.selApps = null;
    this.loadAppearances();
  }
  closeDetail() {
    this.sel = null;
    this.selApps = null;
  }

  loadAppearances() {
    const gid = this.sel;
    if (!gid) return;
    this.http
      .get<any>(
        this.discovery.url(`/entities/${encodeURIComponent(gid)}/appearances`)
      )
      .pipe(catchError(() => of(null)))
      .subscribe((j) => {
        if (this.sel === gid && j)
          this.selApps = (j.appearances || []) as AppearanceLogModel[];
      });
  }

  /** 5s auto-refresh — paused while modals/players are open */
  startAuto() {
    this.stopAuto();
    this.autoSub = interval(5000).subscribe(() => {
      if (!this.paused) this.fetch();
    });
  }
  stopAuto() {
    if (this.autoSub) {
      this.autoSub.unsubscribe();
      this.autoSub = null;
    }
  }

  private static body(err: any): any | null {
    return err && err.status && err.error && typeof err.error === 'object'
      ? err.error
      : null;
  }

  confirmIdentity(
    gid: string
  ): Observable<{ ok: boolean; name?: string; enrolled?: number } | null> {
    return this.http
      .post<any>(
        this.discovery.url(`/registry/${encodeURIComponent(gid)}/confirm`),
        {}
      )
      .pipe(catchError((err) => of(IdentitiesService.body(err))));
  }

  /** shared approve flow (table row + detail drawer): strip message with the
   *  inline Retrain offer — legacy idnConfirm parity */
  approve(gid: string) {
    this.confirmIdentity(gid).subscribe((j) => {
      if (!(j && j.ok)) {
        alert(j ? 'Approve failed.' : 'Approve failed — engine unreachable.');
      } else {
        const name =
          j.name || this.translate.instant('PEOPLE.DETECTED.STATUS_APPROVED');
        this.strip =
          '✓ ' +
          name +
          (j.enrolled
            ? this.translate.instant('PEOPLE.DETECTED.ENROLLED_ADDED', {
                n: j.enrolled,
              })
            : this.translate.instant('PEOPLE.DETECTED.APPROVED_SUFFIX'));
        this.stripRetrain = true;
      }
      this.fetch();
    });
  }
  rejectIdentity(gid: string): Observable<{ ok: boolean } | null> {
    return this.http
      .post<any>(
        this.discovery.url(`/registry/${encodeURIComponent(gid)}/reject`),
        {}
      )
      .pipe(catchError(() => of(null)));
  }
  assignName(
    gid: string,
    name: string
  ): Observable<{ global_id?: string; error?: string } | null> {
    return this.http
      .post<any>(
        this.discovery.url(`/entities/${encodeURIComponent(gid)}/identity`),
        { name }
      )
      .pipe(catchError((err) => of(IdentitiesService.body(err))));
  }
  deleteProfile(
    gid: string
  ): Observable<{ ok: boolean; error?: string } | null> {
    return this.http
      .post<any>(
        this.discovery.url(`/entities/${encodeURIComponent(gid)}/delete`),
        {}
      )
      .pipe(catchError((err) => of(IdentitiesService.body(err))));
  }
  clearUnknowns(): Observable<{
    ok: boolean;
    deleted?: number;
    freed?: number;
  } | null> {
    return this.http
      .post<any>(this.discovery.url('/registry/clear_unknowns'), {})
      .pipe(catchError(() => of(null)));
  }
  resolveMatch(
    matchId: number,
    decision: 'merge' | 'reject'
  ): Observable<{ ok: boolean } | null> {
    return this.http
      .post<any>(this.discovery.url(`/matches/${matchId}/resolve`), {
        decision,
      })
      .pipe(catchError(() => of(null)));
  }

  /** live worker id for a camera — matches by camera_id (fixes the legacy
   *  x.id bug that made the live button always report 'not streaming') */
  liveWid(cameraId: string): Observable<string | null> {
    return this.http.get<any>(this.discovery.url('/detections/cameras')).pipe(
      map((j) => {
        const hit = ((j && j.cameras) || []).find(
          (x: any) => x.camera_id === cameraId && x.live_wid
        );
        return hit ? (hit.live_wid as string) : null;
      }),
      catchError(() => of(null))
    );
  }

  /** deep-link from the Known tab: resolve a display name → gid (confirmed only) */
  gidByName(name: string): Observable<string | null> {
    return this.http
      .get<any>(
        this.discovery.url(`/entities/by-name?name=${encodeURIComponent(name)}`)
      )
      .pipe(
        map((j) => (j && j.global_id) || null),
        catchError(() => of(null))
      );
  }
}
