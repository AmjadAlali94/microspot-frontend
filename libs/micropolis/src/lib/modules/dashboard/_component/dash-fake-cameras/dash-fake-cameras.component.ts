// "Fake cameras" — the dummy YouTube fleet, database-backed (Amjad
// 2026-07-14). Server-paged table over GET /api/v1/fake-cameras; delete goes
// straight to the database, so the camera disappears from the home map on
// its next load. Same floating glass drawer look as the other categories.
import {
  AfterViewInit,
  Component,
  ElementRef,
  HostListener,
  Injector,
  OnDestroy,
  OnInit,
  ViewChild,
  ViewEncapsulation,
} from '@angular/core';
import { BaseComponent } from '../../../../base/base.component';
import { UiSelectOption } from '../../../../ui/select/ui-select.component';
import { AreaTreeNode } from '../../../shared-module/models/geo.model';
import {
  FakeCameraRow,
  FakeCameraService,
} from '../../../shared-module/services/fake-camera.service';
import { GeoDatasetsService } from '../../../shared-module/services/geo-datasets.service';
import { GeoIndexService } from '../../../map/services/geo-index.service';
import { DashCat, dashCatByKey } from '../../core/dash-cats';
import { DashDataService } from '../../services/dash-data.service';
import { DashBackdropService } from '../../services/dash-backdrop.service';
import { DashPendingService } from '../../services/dash-pending.service';
import { DashShellService } from '../../services/dash-shell.service';

const PAGE_SIZE = 50;
const PAGE_SIZES = [50, 100, 150, 200];
const PAGE_SIZE_KEY = 'ms_page_size';

/** split-grid column widths (px) — one source for head + body colgroups. */
const GRID_W: Record<string, number> = {
  name: 250,
  type: 130,
  place: 240,
  area: 180,
  floor: 110,
  stream: 110,
};

@Component({
  selector: 'lib-dash-fake-cameras',
  standalone: false,
  templateUrl: './dash-fake-cameras.component.html',
  styleUrls: ['./dash-fake-cameras.component.scss'],
  encapsulation: ViewEncapsulation.None,
  host: { class: 'dash-cat-host' },
})
export class DashFakeCamerasComponent
  extends BaseComponent
  implements OnInit, AfterViewInit, OnDestroy
{
  @ViewChild('wrap') wrapRef?: ElementRef<HTMLElement>;
  @ViewChild('headTable') headTableRef?: ElementRef<HTMLElement>;

  cat: DashCat | null = dashCatByKey('fake-cameras') || null;

  page = 1; // UI is 1-based; the API is 0-based
  /** rows per page — 50/100/150/200, persisted per browser */
  pageSize = PAGE_SIZE;
  search = '';
  area = '';
  rows: FakeCameraRow[] = [];
  totalElements = 0;
  totalPages = 1;
  loaded = false;
  offline = false;
  toastMsg = '';

  /** multi-area selection (sector→community tree filter) */
  areasSel: string[] = [];

  // per-column filters (Amjad 2026-07-16 generalisation) — all server-side.
  // stream: '' all, 'T' has a stream URL, 'F' none.
  cf = { name: '', kind: '', minFloor: '', maxFloor: '', stream: '' };

  // column picker — visible columns, persisted per browser (dash-table
  // pattern; key = the col()/th/td gate)
  readonly FC_COLS: { key: string; labelKey: string }[] = [
    { key: 'name', labelKey: 'DASHBOARD.TH_NAME' },
    { key: 'type', labelKey: 'DASHBOARD.TH_TYPE' },
    { key: 'place', labelKey: 'DASHBOARD.TH_PLACE' },
    { key: 'area', labelKey: 'DASHBOARD.TH_AREA' },
    { key: 'floor', labelKey: 'DASHBOARD.TH_FLOOR' },
    { key: 'stream', labelKey: 'DASHBOARD.TH_STREAM' },
  ];
  cols: Record<string, boolean> = {};
  colsOpen = false;

  /** THE canonical areas tree — always taken as-is from its source of
   *  truth (GeoIndexService.areaTree()); NEVER derived here. */
  areaNodes: AreaTreeNode[] = [];

  api: FakeCameraService;
  dash: DashDataService;
  shell: DashShellService;
  private backdrop: DashBackdropService;
  private geoDatasets: GeoDatasetsService;
  private geoIndex: GeoIndexService;
  private pendingSvc: DashPendingService;
  private headSyncRaf = 0;
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private reqSeq = 0;

  constructor(injector: Injector) {
    super(injector);
    this.api = injector.get(FakeCameraService);
    this.dash = injector.get(DashDataService);
    this.shell = injector.get(DashShellService);
    this.backdrop = injector.get(DashBackdropService);
    this.geoDatasets = injector.get(GeoDatasetsService);
    this.geoIndex = injector.get(GeoIndexService);
    this.pendingSvc = injector.get(DashPendingService);
  }

  ngOnInit(): void {
    this.dash.loadCore(); // area names + building index for the Place column
    void this.geoDatasets.loadRoadsIndex().catch(() => undefined); // road names
    this.api.loadCount();
    try {
      const ps = Number(localStorage.getItem(PAGE_SIZE_KEY));
      if (PAGE_SIZES.includes(ps)) this.pageSize = ps;
    } catch {
      /* private mode — default size */
    }
    // visible-columns choice survives reloads
    try {
      this.cols = JSON.parse(
        localStorage.getItem('ms_cols_fake-cameras') || '{}'
      );
    } catch {
      this.cols = {};
    }
    // the canonical areas tree for the AREA filter
    void this.geoIndex.load().then(() => {
      this.areaNodes = this.geoIndex.areaTree();
      this.cdRef.detectChanges();
    });
    void this.fetchPage();
  }

  // ── column visibility (unset = visible; dash-table pattern) ───────────────
  col(key: string): boolean {
    return this.cols[key] !== false;
  }

  toggleCol(key: string, ev: Event): void {
    ev.stopPropagation();
    this.cols = { ...this.cols, [key]: !this.col(key) };
    try {
      localStorage.setItem('ms_cols_fake-cameras', JSON.stringify(this.cols));
    } catch {
      /* private mode — in-memory only */
    }
  }

  toggleColsMenu(ev: Event): void {
    ev.stopPropagation();
    this.colsOpen = !this.colsOpen;
  }

  @HostListener('document:click', ['$event'])
  private onDocClick(ev: Event): void {
    if (!this.colsOpen) return;
    if ((ev.target as HTMLElement | null)?.closest('.dash-cols')) return;
    this.colsOpen = false;
    this.cdRef.detectChanges();
  }

  /** shared colgroup widths (visible columns + actions). */
  get gridColWidths(): number[] {
    const out = this.FC_COLS.filter((c) => this.col(c.key)).map(
      (c) => GRID_W[c.key] ?? 120
    );
    out.push(90); // actions
    return out;
  }

  get gridWidthStyle(): string {
    const sum = this.gridColWidths.reduce((a, b) => a + b, 0);
    return 'max(100%, ' + sum + 'px)';
  }

  /** count of visible body columns (+1 actions) for the empty-row colspan. */
  get visibleColspan(): number {
    return this.FC_COLS.filter((c) => this.col(c.key)).length + 1;
  }

  // ── options for the shared lib-ui-select (cached per language) ────────────
  get allText(): string {
    return this.translateService.instant('DASHBOARD.ALL') as string;
  }

  private typeOptsCache: { lang: string; opts: UiSelectOption[] } | null = null;
  get typeOptions(): UiSelectOption[] {
    const lang = this.translateService.currentLang || 'en';
    if (this.typeOptsCache?.lang !== lang) {
      const t = (k: string): string =>
        this.translateService.instant('DASHBOARD.' + k) as string;
      this.typeOptsCache = {
        lang,
        opts: [
          { value: '', label: t('ALL') },
          { value: 'in', label: t('TYPE_BUILDINGS') },
          { value: 'st', label: t('TYPE_ROADS') },
          { value: 'out', label: t('TYPE_OUTDOOR') },
        ],
      };
    }
    return this.typeOptsCache.opts;
  }

  private streamOptsCache: { lang: string; opts: UiSelectOption[] } | null =
    null;
  get streamOptions(): UiSelectOption[] {
    const lang = this.translateService.currentLang || 'en';
    if (this.streamOptsCache?.lang !== lang) {
      const t = (k: string): string =>
        this.translateService.instant('DASHBOARD.' + k) as string;
      this.streamOptsCache = {
        lang,
        opts: [
          { value: '', label: t('ALL') },
          { value: 'T', label: t('YES') },
          { value: 'F', label: t('NO') },
        ],
      };
    }
    return this.streamOptsCache.opts;
  }

  /** debounced per-column filter input (text fields). */
  onColFilter(): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.page = 1;
      void this.fetchPage();
    }, 220);
  }

  ngAfterViewInit(): void {
    setTimeout(() => this.backdrop.updatePadding(), 80);
    // mirror the body's horizontal scroll onto the head table. Driven by a
    // rAF loop (the project's worker-timer shim keeps it alive in hidden
    // tabs, where scroll EVENTS stall with the rendering pipeline) plus the
    // scroll event for instant response when visible.
    const wrap = this.wrapRef?.nativeElement;
    const head = this.headTableRef?.nativeElement;
    if (wrap && head) {
      this.ngZone.runOutsideAngular(() => {
        const box = head.closest('.dash-grid-head') as HTMLElement | null;
        let last = -1;
        let collapsed = false;
        const apply = () => {
          if (wrap.scrollLeft !== last) {
            last = wrap.scrollLeft;
            head.style.transform = 'translateX(' + -last + 'px)';
          }
          // scrolling folds the TITLE row away — only the filters stay
          // (Amjad 2026-07-16); hysteresis avoids flicker at the edge
          const st = wrap.scrollTop;
          if (box && !collapsed && st > 40) {
            collapsed = true;
            box.classList.add('head-collapsed');
          } else if (box && collapsed && st < 8) {
            collapsed = false;
            box.classList.remove('head-collapsed');
          }
        };
        wrap.addEventListener('scroll', apply, { passive: true });
        // deferred so the shell's rAF shim (parent AfterViewInit — runs
        // AFTER the children's) is installed before the loop is scheduled
        setTimeout(() => {
          const loop = () => {
            apply();
            this.headSyncRaf = requestAnimationFrame(loop);
          };
          this.headSyncRaf = requestAnimationFrame(loop);
        }, 0);
      });
    }
  }

  override ngOnDestroy(): void {
    cancelAnimationFrame(this.headSyncRaf);
    if (this.searchTimer) clearTimeout(this.searchTimer);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    super.ngOnDestroy();
  }

  get startIdx(): number {
    return (this.page - 1) * this.pageSize;
  }
  get endIdx(): number {
    return Math.min(this.startIdx + this.pageSize, this.totalElements);
  }

  /** rows-per-page options (Amjad 2026-07-16). */
  readonly pageSizeOptions: UiSelectOption[] = PAGE_SIZES.map((n) => ({
    value: '' + n,
    label: '' + n,
  }));

  onPageSize(v: string): void {
    this.pageSize = Number(v) || PAGE_SIZE;
    try {
      localStorage.setItem(PAGE_SIZE_KEY, String(this.pageSize));
    } catch {
      /* private mode — in-memory only */
    }
    this.page = 1;
    void this.fetchPage();
  }

  private async fetchPage(): Promise<void> {
    const seq = ++this.reqSeq;
    try {
      const p = await this.api.page(
        this.page - 1,
        this.pageSize,
        this.search.trim(),
        this.area,
        {
          areas: this.areasSel.join(','),
          kind: this.cf.kind,
          nameQ: this.cf.name,
          minFloor: this.cf.minFloor,
          maxFloor: this.cf.maxFloor,
          stream: this.cf.stream,
        }
      );
      if (seq !== this.reqSeq) return; // a newer request superseded this one
      this.rows = p.content;
      this.totalElements = p.totalElements;
      this.totalPages = Math.max(1, p.totalPages);
      this.offline = false;
      this.loaded = true;
    } catch {
      if (seq !== this.reqSeq) return;
      this.rows = [];
      this.totalElements = 0;
      this.totalPages = 1;
      this.offline = true;
      this.loaded = true;
    }
    this.cdRef.detectChanges();
  }

  onSearch(v: string): void {
    this.search = v;
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.page = 1;
      void this.fetchPage();
    }, 220);
  }

  onFilterChange(): void {
    this.page = 1;
    void this.fetchPage();
  }

  setPage(p: number): void {
    this.page = Math.min(Math.max(1, p), this.totalPages);
    void this.fetchPage();
    this.wrapRef?.nativeElement.scrollTo({ top: 0, behavior: 'smooth' });
  }

  pagesToShow(): number[] {
    const pages = this.totalPages;
    const cur = this.page;
    const lo = Math.max(1, cur - 2);
    const hi = Math.min(pages, cur + 2);
    const out: number[] = [];
    if (lo > 1) {
      out.push(1);
      if (lo > 2) out.push(-1);
    }
    for (let p = lo; p <= hi; p++) out.push(p);
    if (hi < pages) {
      if (hi < pages - 1) out.push(-1);
      out.push(pages);
    }
    return out;
  }

  trackRow(_: number, r: FakeCameraRow): string {
    return r.id;
  }

  typeKey(r: FakeCameraRow): string {
    return r.kind === 'in'
      ? 'DASHBOARD.TYPE_BUILDINGS'
      : r.kind === 'st'
      ? 'DASHBOARD.TYPE_ROADS'
      : 'DASHBOARD.TYPE_OUTDOOR';
  }

  place(r: FakeCameraRow): string {
    if (r.kind === 'in') {
      const b = r.gId != null ? this.dash.buildingByGId(r.gId) : undefined;
      return b?.name || (r.gId != null ? 'Tower ' + r.gId : '—');
    }
    if (r.kind === 'st') {
      const n = r.rId != null ? this.geoDatasets.roadName(String(r.rId)) : '';
      return n || (r.rId != null ? 'Road #' + r.rId : '—');
    }
    return r.venue || '—';
  }

  floorLabel(r: FakeCameraRow): string {
    if (r.kind !== 'in' || r.floor == null) return '—';
    return r.floor === 1 ? 'G' : String(r.floor);
  }

  rowClick(r: FakeCameraRow): void {
    const lng = r.kind === 'in' ? r.bLng : r.lng;
    const lat = r.kind === 'in' ? r.bLat : r.lat;
    if (lng == null || lat == null) return;
    this.backdrop.flyTo(lng, lat, 17.5);
  }

  openOnMap(r: FakeCameraRow, ev: Event): void {
    ev.stopPropagation();
    this.rowClick(r);
  }

  /** rows minus the STAGED (unsaved) deletes. */
  visibleRows(): FakeCameraRow[] {
    const dels = this.pendingSvc.deletedIds('fake-cameras');
    return dels.size ? this.rows.filter((r) => !dels.has(r.id)) : this.rows;
  }

  del(r: FakeCameraRow, ev: Event): void {
    ev.stopPropagation();
    // staged-save model (Amjad 2026-07-16): the delete queues as a pending
    // change; the topbar Save review is the checkpoint. Only a saved delete
    // leaves the DATABASE (and the home map on its next load).
    this.pendingSvc.stage({
      key: 'fake-cameras:delete:' + r.id,
      scope: 'fake-cameras',
      op: 'delete',
      recId: r.id,
      icon: 'ti-trash',
      title: (
        this.translateService.instant('DASHBOARD.CHG_DEL_CAMERA') as string
      ).replace('{{n}}', r.name + ' (' + r.id + ')'),
      detail: this.dash.areaLabel(r.areaCode),
      apply: async () => {
        const ok = await this.api.remove(r.id);
        if (ok) void this.fetchPage();
        return ok;
      },
    });
    this.showToast(
      this.translateService.instant('DASHBOARD.STAGED_TOAST') as string
    );
  }

  // divider drag — same behaviour as the other category drawers
  onDividerDown(ev: PointerEvent): void {
    ev.preventDefault();
    const main = document.querySelector(
      '.dash-screen .dash-main'
    ) as HTMLElement | null;
    const screen = document.querySelector('.dash-screen') as HTMLElement | null;
    const drawer = document.querySelector(
      '.dash-screen .dash-split-left'
    ) as HTMLElement | null;
    const divider = ev.currentTarget as HTMLElement;
    if (!main || !screen || !drawer) return;
    const left = drawer.getBoundingClientRect().left;
    divider.classList.add('dragging');
    screen.classList.add('dash-resizing');
    const move = (e: PointerEvent) => {
      const w = Math.min(
        Math.max(360, e.clientX - left),
        window.innerWidth - left - 8
      );
      main.style.setProperty('--dash-panel-w', w + 'px');
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      divider.classList.remove('dragging');
      screen.classList.remove('dash-resizing');
      this.backdrop.updatePadding(true);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  private showToast(msg: string): void {
    this.toastMsg = msg;
    this.cdRef.detectChanges();
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastMsg = '';
      this.cdRef.detectChanges();
    }, 2400);
  }
}
