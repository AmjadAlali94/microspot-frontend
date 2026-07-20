// Generic map-data admin table — legacy renderBuildingsAdmin /
// renderRoadsAdmin / renderOutdoorAdmin (dashboard.js) as ONE component
// switched by route data {kind, catIdx?, catKey}. Filter bar + floating
// glass drawer (result bar, table, pagination «‹ ±2 › ») over the live map;
// row click = flyTo highlight; pencil/trash = the v739 in-memory edit model.
// The in-dashboard 3D viewer and the roads columns/merge tooling are the
// next iteration (buttons show a pending toast).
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
  effect,
} from '@angular/core';
import { BaseComponent } from '../../../../base/base.component';
import { UiSelectOption } from '../../../../ui/select/ui-select.component';
import { AreaTreeNode } from '../../../shared-module/models/geo.model';
import { GeoDatasetsService } from '../../../shared-module/services/geo-datasets.service';
import { GeoIndexService } from '../../../map/services/geo-index.service';
import { DashCat, dashCatByKey } from '../../core/dash-cats';
import {
  DashDataService,
  DashKind,
  DashRecord,
  HW_LABELS_EN,
} from '../../services/dash-data.service';
import { DashBackdropService } from '../../services/dash-backdrop.service';
import { BuildingModelDoc } from '../../core/dash-backdrop.controller';
import { DEFAULT_FLOOR_HEIGHT_M } from '../../../map/core/building-query';
import { DashPendingService } from '../../services/dash-pending.service';
import { DashShellService } from '../../services/dash-shell.service';

const PAGE_SIZE = 50;
const PAGE_SIZES = [50, 100, 150, 200];
const PAGE_SIZE_KEY = 'ms_page_size';

/** split-grid column widths (px) per kind — ONE source for the head and
 *  body colgroups, so the two tables always align (Amjad 2026-07-16:
 *  rows must clip below the head section, heads stay translucent). */
const GRID_W: Record<DashKind, Record<string, number>> = {
  buildings: {
    status: 96,
    id: 96,
    name: 250,
    nameAr: 190,
    area: 160,
    height: 110,
    floors: 110,
    parts: 110,
    category: 150,
  },
  roads: {
    status: 96,
    id: 110,
    name: 250,
    type: 130,
    ref: 96,
    oneway: 90,
    maxspeed: 110,
    length: 110,
    width: 110,
    bridge: 84,
    tunnel: 84,
    sector: 140,
    area: 170,
  },
  outdoor: { status: 96, id: 110, name: 280, area: 190 },
};
/** legacy applyBldgFilter cap */
const MATCH_CAP = 300000;

@Component({
  selector: 'lib-dash-table',
  standalone: false,
  templateUrl: './dash-table.component.html',
  styleUrls: ['./dash-table.component.scss'],
  encapsulation: ViewEncapsulation.None,
  // overlay pane: clicks fall through to the map except on our panels
  host: { class: 'dash-cat-host' },
})
export class DashTableComponent
  extends BaseComponent
  implements OnInit, AfterViewInit, OnDestroy
{
  @ViewChild('wrap') wrapRef?: ElementRef<HTMLElement>;
  @ViewChild('headTable') headTableRef?: ElementRef<HTMLElement>;
  @ViewChild('modelPreview') modelPreview?: {
    importDone: (ok: boolean) => void;
    previewAtHeight: (h: number) => void;
  };
  private modalHeightTimer: ReturnType<typeof setTimeout> | null = null;

  kind: DashKind = 'buildings';
  catIdx: number | null = null;
  cat: DashCat | null = null;

  page = 1;
  /** rows per page — 50/100/150/200, persisted per browser */
  pageSize = PAGE_SIZE;
  search = '';
  area = '';
  minH = '';
  maxH = '';
  hwType = '';
  hasName = false;
  isLandmark = false;
  modifiedOnly = false;

  /** multi-area selection (sector→community tree filter, all kinds) */
  areasSel: string[] = [];

  // per-column filters (Amjad 2026-07-16, generalised to every kind);
  // server-side in DB mode, applied locally in the static fallback.
  // yes/no columns (oneway/bridge/tunnel): '' all, 'T' yes, 'F' no.
  cf = {
    src: '',
    id: '',
    name: '',
    nameAr: '',
    cat: '',
    minFl: '',
    maxFl: '',
    minP: '',
    maxP: '',
    ref: '',
    maxspeed: '',
    oneway: '',
    bridge: '',
    tunnel: '',
    sector: '',
    minLen: '',
    maxLen: '',
    minW: '',
    maxW: '',
  };

  // column picker — visible columns per kind, persisted per browser. Each
  // kind lists its columns in render order (key = the col()/th/td gate).
  readonly BLD_COLS: { key: string; labelKey: string }[] = [
    { key: 'status', labelKey: 'DASHBOARD.TH_STATUS' },
    { key: 'id', labelKey: 'DASHBOARD.TH_ID' },
    { key: 'name', labelKey: 'DASHBOARD.TH_NAME' },
    { key: 'nameAr', labelKey: 'DASHBOARD.TH_NAME_AR' },
    { key: 'area', labelKey: 'DASHBOARD.TH_AREA' },
    { key: 'height', labelKey: 'DASHBOARD.TH_HEIGHT' },
    { key: 'floors', labelKey: 'DASHBOARD.TH_FLOORS' },
    { key: 'parts', labelKey: 'DASHBOARD.TH_PARTS' },
    { key: 'category', labelKey: 'DASHBOARD.TH_CATEGORY' },
  ];
  readonly ROADS_COLS: { key: string; labelKey: string }[] = [
    { key: 'status', labelKey: 'DASHBOARD.TH_STATUS' },
    { key: 'id', labelKey: 'DASHBOARD.TH_ID' },
    { key: 'name', labelKey: 'DASHBOARD.TH_NAME' },
    { key: 'type', labelKey: 'DASHBOARD.TH_TYPE' },
    { key: 'ref', labelKey: 'DASHBOARD.TH_REF' },
    { key: 'oneway', labelKey: 'DASHBOARD.TH_ONEWAY' },
    { key: 'maxspeed', labelKey: 'DASHBOARD.TH_MAXSPEED' },
    { key: 'length', labelKey: 'DASHBOARD.TH_LENGTH' },
    { key: 'width', labelKey: 'DASHBOARD.TH_WIDTH' },
    { key: 'bridge', labelKey: 'DASHBOARD.TH_BRIDGE' },
    { key: 'tunnel', labelKey: 'DASHBOARD.TH_TUNNEL' },
    { key: 'sector', labelKey: 'DASHBOARD.TH_SECTOR' },
    { key: 'area', labelKey: 'DASHBOARD.TH_AREA' },
  ];
  readonly OUTDOOR_COLS: { key: string; labelKey: string }[] = [
    { key: 'status', labelKey: 'DASHBOARD.TH_STATUS' },
    { key: 'id', labelKey: 'DASHBOARD.TH_ID' },
    { key: 'name', labelKey: 'DASHBOARD.TH_NAME' },
    { key: 'area', labelKey: 'DASHBOARD.TH_AREA' },
  ];
  cols: Record<string, boolean> = {};
  colsOpen = false;

  /** the column-picker list for the current kind. */
  get pickerCols(): { key: string; labelKey: string }[] {
    return this.kind === 'roads'
      ? this.ROADS_COLS
      : this.kind === 'outdoor'
      ? this.OUTDOOR_COLS
      : this.BLD_COLS;
  }

  results: DashRecord[] = [];
  loaded = false;
  highlightId: string | null = null;
  areas: { c: string; n: string }[] = [];
  toastMsg = '';

  // DB mode (phase 2): server-side paging state
  private dbTotal = 0;
  private dbPages = 1;
  private dbSeq = 0;

  // roads/outdoor map overlay: the FULL filtered id list (legacy rendered
  // the whole filtered set, not just the page — Amjad 2026-07-16)
  private overlayIds: string[] = [];
  private overlayKey = '';
  private overlaySeq = 0;

  // roads multi-select for the merge (legacy _dashSelectedRoads) — static
  // like the legacy window Set so it survives tab switches and pagination
  private static roadSel = new Set<string>();
  private static roadRecCache = new Map<string, DashRecord>();

  // merge modal (legacy openMergeRoadsModal — staged via DashPendingService)
  mergeOpen = false;
  mergeName = '';
  mergePrimary = '';
  mergeRows: { id: string; label: string }[] = [];

  // buildings record modal (legacy openRecordModal)
  modalOpen = false;
  modalRec: DashRecord | null = null;
  /** the edited building's stored 3D model (Amjad 2026-07-16) */
  modalModel: BuildingModelDoc | null = null;
  modalModelLoading = false;
  /** gIds whose auto model was already upserted this session (PUT once) */
  private savedModelIds = new Set<string>();
  /** stored-model cache (gId → doc|null) — the DB is the source of truth
   *  for the yellow models; this only avoids repeat GETs per session. */
  private modelCache = new Map<
    string,
    (BuildingModelDoc & { source: string }) | null
  >();
  m = {
    id: '',
    area: '',
    name: '',
    nameAr: '',
    maxH: '',
    floors: '',
    parts: '',
    lng: '',
    lat: '',
    category: '',
    landmark: '0',
  };

  readonly HW = HW_LABELS_EN;
  dash: DashDataService;
  shell: DashShellService;
  private geoIndex: GeoIndexService;
  private geoDatasets: GeoDatasetsService;
  private backdrop: DashBackdropService;
  private pendingSvc: DashPendingService;
  private headSyncRaf = 0;
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(injector: Injector) {
    super(injector);
    this.dash = injector.get(DashDataService);
    this.shell = injector.get(DashShellService);
    this.geoIndex = injector.get(GeoIndexService);
    this.geoDatasets = injector.get(GeoDatasetsService);
    this.backdrop = injector.get(DashBackdropService);
    this.pendingSvc = injector.get(DashPendingService);
    // dataset arrivals / edits re-filter the table (legacy re-render)
    effect(() => {
      this.dash.tick();
      this.refresh();
      this.cdRef.detectChanges();
    });
  }

  ngOnInit(): void {
    const d = this.route.snapshot.data;
    this.kind = (d['kind'] as DashKind) || 'buildings';
    this.catIdx = (d['catIdx'] as number | undefined) ?? null;
    this.cat = dashCatByKey((d['catKey'] as string) || this.kind) || null;
    // visible-columns choice survives reloads (per kind)
    try {
      this.cols = JSON.parse(
        localStorage.getItem('ms_cols_' + this.kind) || '{}'
      );
    } catch {
      this.cols = {};
    }
    try {
      const ps = Number(localStorage.getItem(PAGE_SIZE_KEY));
      if (PAGE_SIZES.includes(ps)) this.pageSize = ps;
    } catch {
      /* private mode — default size */
    }
    this.dash.loadCore();
    if (this.kind === 'roads') void this.dash.loadRoadsMeta();
    if (this.kind === 'buildings') {
      // the Category filter is a LIST (Amjad 2026-07-16) — distinct DB values
      void this.dash.fetchBuildingCategories().then((list) => {
        this.categories = list;
        this.cdRef.detectChanges();
      });
    }
    if (this.kind === 'buildings') {
      // map ↔ table interactivity (buildings-3d port): hover glow + click a
      // building on the backdrop → select its row (legacy behaviour)
      this.backdrop.setBuildingHandlers({
        onPick: (lng, lat, osmId) =>
          this.ngZone.run(() => void this.pickBuildingRow(lng, lat, osmId)),
        onClear: () =>
          this.ngZone.run(() => {
            this.highlightId = null;
            this.cdRef.detectChanges();
          }),
        // DB-first hover: the stored model near the pointer wins over tiles
        resolveModel: async (lng, lat) => {
          const found = this.dash.findBuildingNear(lng, lat);
          return found ? this.cachedModel(String(found.record[0])) : null;
        },
      });
    }
    if (this.kind === 'roads') {
      // roads ↔ map interactivity (legacy interactive-roads): the current
      // page's roads are clickable orange lines; a click selects its row
      this.backdrop.setRoadHandlers({
        onPick: (rId) => this.ngZone.run(() => void this.pickRoadRow(rId)),
        // legacy v736: a click on empty map space clears the row highlight
        // AND the whole merge selection
        onClear: () =>
          this.ngZone.run(() => {
            this.highlightId = null;
            DashTableComponent.roadSel.clear();
            this.cdRef.detectChanges();
          }),
        // legacy v734: Shift+Click near a road toggles it in/out of the
        // merge selection without moving the camera
        onShiftToggle: (rId) =>
          this.ngZone.run(() => this.shiftToggleRoad(rId)),
      });
      void this.geoDatasets.loadRoads().then(() => {
        this.refreshInteractiveRoads();
        // returning to the tab repaints the surviving selection (legacy)
        if (DashTableComponent.roadSel.size) this.paintRoadSel(false);
      });
    }
    if (this.kind === 'outdoor') {
      // outdoor ↔ map interactivity (legacy interactive-outdoor)
      this.backdrop.setOutdoorHandlers({
        onPick: (oId) => this.ngZone.run(() => void this.pickOutdoorRow(oId)),
        onClear: () =>
          this.ngZone.run(() => {
            this.highlightId = null;
            this.cdRef.detectChanges();
          }),
      });
      void this.geoDatasets
        .loadOutdoorGeom()
        .then(() => this.refreshInteractiveOutdoor());
    }
    // the canonical areas tree for the AREA filter — from its source of
    // truth, exactly as the Areas table structures it (every kind)
    void this.geoIndex.load().then(() => {
      this.areaNodes = this.geoIndex.areaTree();
      this.cdRef.detectChanges();
    });
    this.refresh();
  }

  // ── column visibility (unset = visible) ────────────────────────────────────
  col(key: string): boolean {
    return this.cols[key] !== false;
  }

  toggleCol(key: string, ev: Event): void {
    ev.stopPropagation();
    this.cols = { ...this.cols, [key]: !this.col(key) };
    try {
      localStorage.setItem('ms_cols_' + this.kind, JSON.stringify(this.cols));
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

  /** shared colgroup widths (visible columns + actions) — head and body
   *  tables render the SAME list, keeping them pixel-aligned. */
  get gridColWidths(): number[] {
    const m = GRID_W[this.kind];
    const out = this.pickerCols
      .filter((c) => this.col(c.key))
      .map((c) => m[c.key] ?? 120);
    if (this.kind === 'roads') out.unshift(36); // merge-select checkbox
    out.push(this.kind === 'buildings' ? 150 : 110); // actions
    return out;
  }

  /** stretch to the card when narrow, else the exact column sum. */
  get gridWidthStyle(): string {
    const sum = this.gridColWidths.reduce((a, b) => a + b, 0);
    return 'max(100%, ' + sum + 'px)';
  }

  /** count of visible body columns (+1 actions) for the empty-row colspan. */
  get visibleColspan(): number {
    return (
      this.pickerCols.filter((c) => this.col(c.key)).length +
      (this.kind === 'roads' ? 2 : 1) // roads: + the merge-select checkbox
    );
  }

  // ── options for the shared lib-ui-select (cached per language/areas) ───────
  private statusOptsCache: { lang: string; opts: UiSelectOption[] } | null =
    null;
  get statusOptions(): UiSelectOption[] {
    const lang = this.translateService.currentLang || 'en';
    if (this.statusOptsCache?.lang !== lang) {
      const t = (k: string): string =>
        this.translateService.instant('DASHBOARD.' + k) as string;
      this.statusOptsCache = {
        lang,
        opts: [
          { value: '', label: t('ALL') },
          { value: 'original', label: t('STATUS_ORIGINAL') },
          { value: 'modified', label: t('STATUS_MODIFIED') },
          { value: 'added', label: t('STATUS_NEW') },
          // any edit (modified OR new) — folds the old checkbox into the list
          { value: 'edited', label: t('MODIFIED_ONLY') },
        ],
      };
    }
    return this.statusOptsCache.opts;
  }

  /** record-modal Area field options (no "All" entry — a record must
   *  belong to one area; the >12 length turns on the type-to-filter box). */
  private areaOptsCache: {
    src: { c: string; n: string }[];
    opts: UiSelectOption[];
  } | null = null;
  get modalAreaOptions(): UiSelectOption[] {
    if (this.areaOptsCache?.src !== this.areas) {
      this.areaOptsCache = {
        src: this.areas,
        opts: this.areas.map((a) => ({ value: a.c, label: a.n })),
      };
    }
    return this.areaOptsCache.opts;
  }

  /** record-modal Landmark field options (the m.landmark '0'/'1' model). */
  private lmOptsCache: { lang: string; opts: UiSelectOption[] } | null = null;
  get landmarkOptions(): UiSelectOption[] {
    const lang = this.translateService.currentLang || 'en';
    if (this.lmOptsCache?.lang !== lang) {
      const t = (k: string): string =>
        this.translateService.instant('DASHBOARD.' + k) as string;
      this.lmOptsCache = {
        lang,
        opts: [
          { value: '0', label: t('NO') },
          { value: '1', label: t('YES') },
        ],
      };
    }
    return this.lmOptsCache.opts;
  }

  /** road-type filter options (legacy HW_LABELS_EN verbatim). */
  private typeOptsCache: { lang: string; opts: UiSelectOption[] } | null = null;
  get typeOptions(): UiSelectOption[] {
    const lang = this.translateService.currentLang || 'en';
    if (this.typeOptsCache?.lang !== lang) {
      this.typeOptsCache = {
        lang,
        opts: [
          { value: '', label: this.allText },
          ...HW_LABELS_EN.map((h, i) => ({ value: '' + i, label: h })),
        ],
      };
    }
    return this.typeOptsCache.opts;
  }

  /** yes/no column filter options (bridge/tunnel). */
  private ynOptsCache: { lang: string; opts: UiSelectOption[] } | null = null;
  get ynOptions(): UiSelectOption[] {
    const lang = this.translateService.currentLang || 'en';
    if (this.ynOptsCache?.lang !== lang) {
      const t = (k: string): string =>
        this.translateService.instant('DASHBOARD.' + k) as string;
      this.ynOptsCache = {
        lang,
        opts: [
          { value: '', label: t('ALL') },
          { value: 'T', label: t('YES') },
          { value: 'F', label: t('NO') },
        ],
      };
    }
    return this.ynOptsCache.opts;
  }

  /** oneway filter — the raw column values, shown verbatim like the
   *  legacy table (data holds F = forward-only, B = both directions). */
  private onewayOptsCache: { lang: string; opts: UiSelectOption[] } | null =
    null;
  get onewayOptions(): UiSelectOption[] {
    const lang = this.translateService.currentLang || 'en';
    if (this.onewayOptsCache?.lang !== lang) {
      this.onewayOptsCache = {
        lang,
        opts: [
          { value: '', label: this.allText },
          { value: 'F', label: 'F' },
          { value: 'B', label: 'B' },
        ],
      };
    }
    return this.onewayOptsCache.opts;
  }

  /** buildings Category filter values (distinct, from the DB). */
  categories: string[] = [];
  private catOptsCache: {
    lang: string;
    src: string[];
    opts: UiSelectOption[];
  } | null = null;
  get catOptions(): UiSelectOption[] {
    const lang = this.translateService.currentLang || 'en';
    if (
      this.catOptsCache?.src !== this.categories ||
      this.catOptsCache?.lang !== lang
    ) {
      this.catOptsCache = {
        lang,
        src: this.categories,
        opts: [
          { value: '', label: this.allText },
          ...this.categories.map((c) => ({ value: c, label: c })),
        ],
      };
    }
    return this.catOptsCache.opts;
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
    this.refresh();
  }

  /** THE canonical areas tree (Sector → District group → Community) — always
   *  taken as-is from its source of truth (GeoIndexService.areaTree(), the
   *  same structure the Areas table shows). NEVER derived here (Amjad
   *  2026-07-16: never derive the areas tree here — its own table is the
   *  source). */
  areaNodes: AreaTreeNode[] = [];

  get allText(): string {
    return this.translateService.instant('DASHBOARD.ALL') as string;
  }

  /** debounced per-column filter input (text fields). */
  onColFilter(): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.page = 1;
      this.refresh();
      this.cdRef.detectChanges();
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
    if (this.kind === 'buildings') this.backdrop.setBuildingHandlers(null);
    if (this.kind === 'roads') this.backdrop.setRoadHandlers(null);
    if (this.kind === 'outdoor') this.backdrop.setOutdoorHandlers(null);
    cancelAnimationFrame(this.headSyncRaf);
    if (this.searchTimer) clearTimeout(this.searchTimer);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    super.ngOnDestroy();
  }

  get isBld(): boolean {
    return this.kind === 'buildings';
  }
  get colspan(): number {
    return this.kind === 'buildings' ? 9 : this.kind === 'roads' ? 14 : 5;
  }
  get nounKey(): string {
    return this.kind === 'buildings'
      ? 'DASHBOARD.NOUN_BUILDINGS'
      : this.kind === 'roads'
      ? 'DASHBOARD.NOUN_ROADS'
      : 'DASHBOARD.NOUN_ITEMS';
  }
  get addLabelKey(): string {
    return this.kind === 'buildings'
      ? 'DASHBOARD.ADD_BUILDING'
      : this.kind === 'roads'
      ? 'DASHBOARD.ADD_ROAD'
      : 'DASHBOARD.ADD_ITEM';
  }
  get total(): number {
    return this.dash.dbMode() ? this.dbTotal : this.results.length;
  }
  get totalPages(): number {
    return this.dash.dbMode()
      ? this.dbPages
      : Math.max(1, Math.ceil(this.total / this.pageSize));
  }
  get startIdx(): number {
    return (this.page - 1) * this.pageSize;
  }
  get endIdx(): number {
    return Math.min(this.startIdx + this.pageSize, this.total);
  }

  pageRows(): DashRecord[] {
    if (!this.dash.dbMode())
      return this.results.slice(this.startIdx, this.startIdx + this.pageSize);
    // one server page at a time, with the STAGED (unsaved) changes overlaid
    // so Amjad sees his edits before pressing Save
    const dels = this.pendingSvc.deletedIds(this.kind);
    const edits = this.pendingSvc.edits(this.kind);
    let rows = this.results;
    if (dels.size || edits.size) {
      rows = rows
        .filter((r) => !dels.has(String(r.id)))
        .map((r) => {
          const p = edits.get(String(r.id));
          if (!p) return r;
          return {
            ...r,
            ...p,
            _src: r._src === 'added' ? 'added' : 'modified',
          } as DashRecord;
        });
    }
    if (this.page === 1) {
      const adds = this.pendingSvc.adds(this.kind);
      if (adds.length) rows = [...adds, ...rows];
    }
    return rows;
  }

  trackRow(_: number, r: DashRecord): number {
    return r.id;
  }

  statusKey(r: DashRecord): string {
    return r._src === 'added'
      ? 'DASHBOARD.STATUS_NEW'
      : r._src === 'modified'
      ? 'DASHBOARD.STATUS_MODIFIED'
      : 'DASHBOARD.STATUS_ORIGINAL';
  }

  /** null = nobody knows (no source floor count, no source height) — the cell
   *  says so rather than inventing one (Amjad 2026-07-17). */
  floors(r: DashRecord): number | null {
    // DB mode: the explicit floors column wins (shared across apps);
    // fallback: the legacy browser-local override + auto rule
    if (this.dash.dbMode() && r.floors != null && r.floors >= 1)
      return r.floors;
    if (this.dash.dbMode())
      return r.maxH != null
        ? Math.max(1, Math.round(r.maxH / DEFAULT_FLOOR_HEIGHT_M))
        : null;
    return this.dash.floorsFor(r.id, r.maxH);
  }

  hwLabel(i: number | undefined): string {
    return i != null && HW_LABELS_EN[i] != null ? HW_LABELS_EN[i] : '—';
  }

  yesNo(v: string | undefined): string {
    // legacy: bridge/tunnel render 'Yes' for 'T', 'No' for any other
    // value, '—' when empty (oneway shows its raw value instead)
    if (v === 'T' || v === 'yes')
      return this.translateService.instant('DASHBOARD.YES') as string;
    if (v) return this.translateService.instant('DASHBOARD.NO') as string;
    return '—';
  }

  // ── filtering (DB mode: server-side; fallback: legacy local filters) ──────
  private refresh(): void {
    this.areas = this.dash.areasSorted();
    if (this.dash.dbMode()) {
      void this.fetchDbPage();
      return;
    }
    const all = this.dash.records(this.kind, this.catIdx ?? undefined);
    this.loaded =
      this.kind === 'buildings'
        ? this.dash.countBuildings() != null
        : this.kind === 'roads'
        ? this.dash.countRoads() != null
        : this.dash.countOutdoor(this.catIdx ?? 0) != null;
    const q = this.search.trim().toLowerCase();
    const minH = this.minH === '' ? null : Number(this.minH);
    const maxH = this.maxH === '' ? null : Number(this.maxH);
    const cf = this.cf;
    const num = (s: string): number | null =>
      s === '' || isNaN(Number(s)) ? null : Number(s);
    const minFl = num(cf.minFl);
    const maxFl = num(cf.maxFl);
    const minP = num(cf.minP);
    const maxP = num(cf.maxP);
    const minLen = num(cf.minLen);
    const maxLen = num(cf.maxLen);
    const minW = num(cf.minW);
    const maxW = num(cf.maxW);
    // yes/no column filter: '' all, 'T' yes, 'F' no (legacy 'T'/'yes' = yes)
    const yn = (v: string | undefined, want: string): boolean =>
      want === '' ||
      (want === 'T' ? v === 'T' || v === 'yes' : v !== 'T' && v !== 'yes');
    const out: DashRecord[] = [];
    for (const b of all) {
      if (this.area && String(b.areaCode) !== this.area) continue;
      // shared per-column filters (mirror the server-side semantics)
      if (this.areasSel.length && !this.areasSel.includes(String(b.areaCode)))
        continue;
      if (cf.src === 'edited') {
        if (b._src === 'original') continue;
      } else if (cf.src && b._src !== cf.src) continue;
      if (cf.id && String(b.id).indexOf(cf.id.trim()) < 0) continue;
      if (
        cf.name &&
        (b.name || '').toLowerCase().indexOf(cf.name.trim().toLowerCase()) < 0
      )
        continue;
      if (this.kind === 'buildings') {
        if (minH != null && (b.maxH || 0) < minH) continue;
        if (maxH != null && (b.maxH || 0) > maxH) continue;
        if (this.isLandmark && !b.landmark) continue;
        if (cf.nameAr && (b.nameAr || '').indexOf(cf.nameAr.trim()) < 0)
          continue;
        if (
          cf.cat &&
          (b.category || '').toLowerCase() !== cf.cat.trim().toLowerCase()
        )
          continue;
        if (minFl != null || maxFl != null) {
          const fl = this.floors(b);
          // unknown floors match no numeric range — filtering by floors asks
          // for buildings we know the floors of
          if (fl == null) continue;
          if (minFl != null && fl < minFl) continue;
          if (maxFl != null && fl > maxFl) continue;
        }
        if (minP != null && (b.parts || 1) < minP) continue;
        if (maxP != null && (b.parts || 1) > maxP) continue;
      }
      if (this.kind === 'roads') {
        if (this.hwType !== '' && String(b.hwIdx) !== this.hwType) continue;
        const mt = b.meta || {};
        if (
          cf.ref &&
          (mt.ref || '').toLowerCase().indexOf(cf.ref.trim().toLowerCase()) < 0
        )
          continue;
        if (
          cf.maxspeed &&
          String(mt.maxspeed || '').indexOf(cf.maxspeed.trim()) < 0
        )
          continue;
        if (cf.oneway && (mt.oneway || '') !== cf.oneway) continue;
        if (!yn(mt.bridge, cf.bridge)) continue;
        if (!yn(mt.tunnel, cf.tunnel)) continue;
        if (cf.sector && String(mt.sector ?? '').indexOf(cf.sector.trim()) < 0)
          continue;
        if (minLen != null && (mt.length_m ?? 0) < minLen) continue;
        if (maxLen != null && (mt.length_m ?? 0) > maxLen) continue;
        if (minW != null && (mt.width_m ?? 0) < minW) continue;
        if (maxW != null && (mt.width_m ?? 0) > maxW) continue;
      }
      if (this.hasName && !b.name) continue;
      if (this.modifiedOnly && b._src === 'original') continue;
      if (q) {
        const blob = (
          b.name +
          ' ' +
          (b.category || '') +
          ' ' +
          b.id +
          ' ' +
          this.dash.areaLabel(b.areaCode)
        ).toLowerCase();
        if (blob.indexOf(q) < 0) continue;
      }
      out.push(b);
      if (out.length > MATCH_CAP) break;
    }
    this.results = out;
    if (this.page > this.totalPages) this.page = this.totalPages;
    this.refreshMapOverlay();
  }

  onSearch(v: string): void {
    this.search = v;
    if (this.searchTimer) clearTimeout(this.searchTimer);
    // legacy 220ms debounce
    this.searchTimer = setTimeout(() => {
      this.page = 1;
      this.refresh();
      this.cdRef.detectChanges();
    }, 220);
  }

  onFilterChange(): void {
    this.page = 1;
    this.refresh();
  }

  /** legacy _highlightBuildingInDash: map click → nearest building record
   *  → highlight its table row, paging to it when off-page. Silently does
   *  nothing when the building is filtered out (legacy behaviour). */
  private async pickBuildingRow(
    lng: number,
    lat: number,
    osmId?: string | number | null
  ): Promise<void> {
    // BY ID first (Amjad 2026-07-17): the map hands us the building's source
    // id, and every record now carries it, so the row is exact. Nearest-
    // centroid was the old guess — with 15 buildings in a 60 m cluster it
    // opened a neighbour's row, and buildings with no record of their own
    // silently opened someone else's.
    const byId = osmId != null ? this.dash.findBuildingByOsmId(osmId) : null;
    const found = byId ?? this.dash.findBuildingNear(lng, lat);
    if (!found) return;
    const gId = String(found.record[0]);
    // the click handler just selected the footprint — DB model wins; the
    // tile-derived envelope only seeds the DB the first time
    void this.applyDbModel(gId, this.backdrop.getSelectionModel());
    if (this.pageRows().some((r) => String(r.id) === gId)) {
      this.scrollToRow(gId);
      return;
    }
    if (!this.dash.dbMode()) return;
    const idx = await this.dash.fetchBuildingRank(gId, this.currentFilters());
    if (idx < 0) return;
    this.page = Math.floor(idx / this.pageSize) + 1;
    await this.fetchDbPage();
    this.scrollToRow(gId);
  }

  private scrollToRow(gId: string): void {
    this.highlightId = gId;
    this.cdRef.detectChanges();
    const tr = this.wrapRef?.nativeElement.querySelector(
      'tr[data-rowid="' + gId + '"]'
    ) as HTMLElement | null;
    tr?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  /** the full filter payload the server page + rank queries share. */
  private currentFilters(): Parameters<DashDataService['fetchGeoPage']>[2] {
    return {
      page: this.page - 1,
      size: this.pageSize,
      q: this.search.trim(),
      area: this.area,
      minH: this.minH,
      maxH: this.maxH,
      hwType: this.hwType,
      hasName: this.hasName,
      landmark: this.isLandmark,
      // 'edited' status option = the old modified-only semantics
      modifiedOnly: this.modifiedOnly || this.cf.src === 'edited',
      // per-column filters (the service sends the current kind's keys)
      areas: this.areasSel.join(','),
      idQ: this.cf.id,
      nameQ: this.cf.name,
      nameArQ: this.cf.nameAr,
      catQ: this.cf.cat,
      src: this.cf.src === 'edited' ? '' : this.cf.src,
      minFl: this.cf.minFl,
      maxFl: this.cf.maxFl,
      minP: this.cf.minP,
      maxP: this.cf.maxP,
      refQ: this.cf.ref,
      maxspeedQ: this.cf.maxspeed,
      oneway: this.cf.oneway,
      bridge: this.cf.bridge,
      tunnel: this.cf.tunnel,
      sectorQ: this.cf.sector,
      minLen: this.cf.minLen,
      maxLen: this.cf.maxLen,
      minW: this.cf.minW,
      maxW: this.cf.maxW,
    };
  }

  /** DB mode: one server page with the current filters. */
  private async fetchDbPage(): Promise<void> {
    const seq = ++this.dbSeq;
    try {
      const p = await this.dash.fetchGeoPage(
        this.kind,
        this.catIdx,
        this.currentFilters()
      );
      if (seq !== this.dbSeq) return; // superseded by a newer request
      this.results = p.rows;
      this.dbTotal = p.totalElements;
      this.dbPages = p.totalPages;
      this.loaded = true;
      if (this.page > this.dbPages) this.page = this.dbPages;
      this.refreshMapOverlay();
      void this.syncOverlayIds();
    } catch {
      if (seq !== this.dbSeq) return;
      this.results = [];
      this.dbTotal = 0;
      this.dbPages = 1;
      this.loaded = true;
    }
    this.cdRef.detectChanges();
  }

  setPage(p: number): void {
    this.page = Math.min(Math.max(1, p), this.totalPages);
    if (this.dash.dbMode()) void this.fetchDbPage();
    // legacy setPageFor smooth-scrolls the wrap to top
    this.wrapRef?.nativeElement.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /** legacy pagination: ±2 window with … ellipses (-1 sentinel). */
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

  // ── row interactions ────────────────────────────────────────────────────────
  rowClick(r: DashRecord): void {
    this.highlightId = String(r.id);
    if (this.kind === 'roads' || this.kind === 'outdoor') {
      // legacy clickRoadRow/clickOutdoorRow: paint + fit the camera
      this.selectRecordOnMap(r, true);
      return;
    }
    this.backdrop.flyTo(r.lng, r.lat, 17);
    if (this.kind === 'buildings')
      this.backdrop.selectBuildingAt(r.lng, r.lat, (m) => {
        void this.applyDbModel(String(r.id), m);
      });
  }

  openOnMap(r: DashRecord, ev: Event): void {
    ev.stopPropagation();
    this.highlightId = String(r.id);
    if (this.kind === 'roads' || this.kind === 'outdoor') {
      this.selectRecordOnMap(r, true);
      return;
    }
    this.backdrop.flyTo(r.lng, r.lat, 18, { pitch: 60 });
    if (this.kind === 'buildings')
      this.backdrop.selectBuildingAt(r.lng, r.lat, (m) => {
        void this.applyDbModel(String(r.id), m);
      });
  }

  // ── roads/outdoor ↔ map interactivity (legacy interactive overlays) ──

  /** push the FULL filtered set's geometries to the map overlay (legacy
   *  rendered all filtered results; the current page is the early fallback
   *  until the ids list arrives). */
  private refreshMapOverlay(): void {
    if (this.kind === 'roads') this.refreshInteractiveRoads();
    else if (this.kind === 'outdoor') this.refreshInteractiveOutdoor();
  }

  /** the overlay's id list: full filtered set (DB ids / static results),
   *  page rows while the ids fetch is in flight. */
  private overlayIdList(): string[] {
    if (!this.dash.dbMode()) return this.results.map((r) => String(r.id));
    return this.overlayIds.length
      ? this.overlayIds
      : this.pageRows().map((r) => String(r.id));
  }

  /** refetch the full filtered id list when the FILTERS change (not the
   *  page) — index/pageSize maps a clicked feature to its page. */
  private async syncOverlayIds(): Promise<void> {
    if (this.kind !== 'roads' && this.kind !== 'outdoor') return;
    if (!this.dash.dbMode()) return;
    const f = this.currentFilters();
    const key = JSON.stringify({ ...f, page: 0, size: 0 });
    if (key === this.overlayKey) return;
    this.overlayKey = key;
    const seq = ++this.overlaySeq;
    const ids = await this.dash.fetchOverlayIds(this.kind, this.catIdx, f);
    if (seq !== this.overlaySeq) return;
    this.overlayIds = ids;
    this.refreshMapOverlay();
  }

  private roadsGeomRetry = false;
  private refreshInteractiveRoads(): void {
    const geom = this.geoDatasets.geom;
    if (!Object.keys(geom).length) {
      // ids can land before the heavy geom file — rebuild once it does
      if (!this.roadsGeomRetry) {
        this.roadsGeomRetry = true;
        void this.geoDatasets
          .loadRoads()
          .then(() => this.refreshInteractiveRoads());
      }
      return;
    }
    const seen = new Set<string>();
    const features: GeoJSON.Feature[] = [];
    for (const key of this.overlayIdList()) {
      if (seen.has(key)) continue;
      seen.add(key);
      const g = geom[key];
      if (!g || !g[1] || !g[1].length) continue;
      features.push({
        type: 'Feature',
        properties: { rId: key, hw: g[0] },
        geometry: { type: 'MultiLineString', coordinates: g[1] },
      });
    }
    this.backdrop.setInteractiveRoads(features);
  }

  private outdoorGeomRetry = false;
  private refreshInteractiveOutdoor(): void {
    const geom = this.geoDatasets.outdoorGeom;
    if (!Object.keys(geom).length) {
      if (!this.outdoorGeomRetry) {
        this.outdoorGeomRetry = true;
        void this.geoDatasets
          .loadOutdoorGeom()
          .then(() => this.refreshInteractiveOutdoor());
      }
      return;
    }
    const seen = new Set<string>();
    const features: GeoJSON.Feature[] = [];
    for (const key of this.overlayIdList()) {
      if (seen.has(key)) continue;
      seen.add(key);
      const g = geom[key];
      if (!g || !g[1] || !g[1].length) continue;
      features.push({
        type: 'Feature',
        properties: { oId: key, catIdx: g[0] },
        geometry: {
          type: 'MultiPolygon',
          coordinates: g[1].map((ring) => [ring]),
        },
      });
    }
    this.backdrop.setInteractiveOutdoor(features);
  }

  private roadSelectionFeatures(rId: string): GeoJSON.Feature[] {
    const g = this.geoDatasets.geom[rId];
    if (!g || !g[1]) return [];
    return g[1].map((line) => ({
      type: 'Feature' as const,
      properties: { rId, hw: g[0] },
      geometry: { type: 'LineString' as const, coordinates: line },
    }));
  }

  private outdoorSelectionFeatures(oId: string): GeoJSON.Feature[] {
    const g = this.geoDatasets.outdoorGeom[oId];
    if (!g || !g[1]) return [];
    return g[1].map((ring) => ({
      type: 'Feature' as const,
      properties: { oId, catIdx: g[0] },
      geometry: { type: 'Polygon' as const, coordinates: [ring] },
    }));
  }

  /** paint the record's geometry as the selection (fit = legacy fly). No
   *  geometry → plain fly to the record's point (legacy fallback). */
  private selectRecordOnMap(r: DashRecord, fit: boolean): void {
    if (this.kind === 'roads') {
      const feats = this.roadSelectionFeatures(String(r.id));
      if (feats.length) {
        this.backdrop.selectRoad(feats, fit);
        return;
      }
    } else if (this.kind === 'outdoor') {
      const feats = this.outdoorSelectionFeatures(String(r.id));
      if (feats.length) {
        this.backdrop.selectOutdoor(feats, fit);
        return;
      }
    }
    this.backdrop.flyTo(r.lng, r.lat, 17);
  }

  /** map click on a road line → paginate to its row (legacy
   *  highlightRoadRow: index in the full filtered list / pageSize),
   *  highlight + paint the selection. */
  private async pickRoadRow(rId: string): Promise<void> {
    await this.jumpToOverlayRow(rId);
    // legacy v736: a map click on a road also ticks its checkbox — adds it
    // to the merge selection (never removes)
    DashTableComponent.roadSel.add(rId);
    this.cacheRoadRec(rId);
    const feats = this.roadSelectionFeatures(rId);
    if (feats.length) this.backdrop.selectRoad(feats, true);
  }

  // ── roads multi-select + merge (legacy v269/v734/v736) ──────────────────
  get roadSelCount(): number {
    return DashTableComponent.roadSel.size;
  }

  roadSelected(id: string | number): boolean {
    return DashTableComponent.roadSel.has(String(id));
  }

  get allPageRoadsSelected(): boolean {
    const rows = this.pageRows();
    return (
      rows.length > 0 &&
      rows.every((r) => DashTableComponent.roadSel.has(String(r.id)))
    );
  }

  /** row checkbox — plain independent toggle (legacy toggleRoadSelect):
   *  repaints every selected road and fits the camera over them. */
  toggleRoadSelect(r: DashRecord, ev: Event): void {
    ev.stopPropagation();
    const id = String(r.id);
    if ((ev.target as HTMLInputElement).checked)
      DashTableComponent.roadSel.add(id);
    else DashTableComponent.roadSel.delete(id);
    DashTableComponent.roadRecCache.set(id, r);
    this.paintRoadSel(true);
  }

  /** header checkbox — the CURRENT PAGE only (legacy toggleSelectAllRoads);
   *  selections made on other pages stay in the set. */
  toggleSelectAllRoads(ev: Event): void {
    const on = (ev.target as HTMLInputElement).checked;
    for (const r of this.pageRows()) {
      const id = String(r.id);
      if (on) {
        DashTableComponent.roadSel.add(id);
        DashTableComponent.roadRecCache.set(id, r);
      } else DashTableComponent.roadSel.delete(id);
    }
    this.paintRoadSel(true);
  }

  /** map Shift+Click (legacy toggleRoadSelectById): pure toggle, repaint
   *  with NO camera move so stacking picks doesn't yank the view. */
  private shiftToggleRoad(rId: string): void {
    if (DashTableComponent.roadSel.has(rId))
      DashTableComponent.roadSel.delete(rId);
    else DashTableComponent.roadSel.add(rId);
    this.cacheRoadRec(rId);
    this.paintRoadSel(false);
    this.cdRef.detectChanges();
  }

  private cacheRoadRec(rId: string): void {
    const rec = this.pageRows().find((x) => String(x.id) === rId);
    if (rec) DashTableComponent.roadRecCache.set(rId, rec);
  }

  /** legacy showSelectedRoadsOnMap: paint EVERY selected road yellow. */
  private paintRoadSel(fit: boolean): void {
    let feats: GeoJSON.Feature[] = [];
    for (const id of DashTableComponent.roadSel)
      feats = feats.concat(this.roadSelectionFeatures(id));
    this.backdrop.selectRoad(feats, fit && feats.length > 0);
  }

  /** legacy openMergeRoadsModal: pick the primary + the merged name. */
  openMerge(): void {
    const ids = Array.from(DashTableComponent.roadSel);
    if (ids.length < 2) return;
    this.mergeRows = ids.map((id) => {
      const rec = DashTableComponent.roadRecCache.get(id);
      const hw = rec?.hwIdx ?? (this.geoDatasets.geom[id]?.[0] as number);
      const bits = [
        rec?.name || '—',
        this.hwLabel(hw),
        rec ? this.dash.areaLabel(rec.areaCode) : '',
        '#' + id,
      ].filter(Boolean);
      return { id, label: bits.join(' · ') };
    });
    this.mergePrimary = ids[0];
    this.mergeName =
      ids
        .map((id) => DashTableComponent.roadRecCache.get(id)?.name)
        .find((n) => !!n) || '';
    this.mergeOpen = true;
  }

  onMergeBg(ev: MouseEvent): void {
    if (ev.target === ev.currentTarget) this.mergeOpen = false;
  }

  /** stage the merge as ONE pending change (the review dialog shows it;
   *  Save replays it against POST /roads/merge — the only DB write path). */
  confirmMerge(): void {
    const ids = Array.from(DashTableComponent.roadSel);
    const primary = this.mergePrimary;
    if (!primary || ids.length < 2) return;
    const others = ids.filter((x) => x !== primary);
    const name = this.mergeName.trim();
    const g = this.geoDatasets.geom;
    const p = g[primary];
    if (!p) {
      this.showToast(
        this.translateService.instant('DASHBOARD.MERGE_NO_GEOM') as string
      );
      return;
    }
    // combined geometry, legacy mergeRoadsConfirm: the primary keeps its
    // type, the others' lines are concatenated onto it
    let lines = (p[1] || []).slice();
    for (const id of others) {
      const o = g[id];
      if (o && o[1]) lines = lines.concat(o[1]);
    }
    const model = [p[0], lines];
    const geoDatasets = this.geoDatasets;
    this.pendingSvc.stage({
      key: 'roads:merge:' + primary,
      scope: 'roads',
      op: 'edit',
      recId: primary,
      icon: 'ti-arrows-join',
      title:
        (this.translateService.instant('DASHBOARD.MERGE') as string) +
        ' → #' +
        primary,
      detail: (name ? name + ' · ' : '') + '#' + others.join(' + #'),
      patch: name ? { name } : {},
      alsoDeletes: others,
      apply: async () => {
        try {
          const r = await fetch('/api/v1/geo/roads/merge', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              primaryId: Number(primary),
              otherIds: others.map(Number),
              name: name || null,
              model,
            }),
          });
          if (!r.ok) return false;
          geoDatasets.mergeRoadGeomLocal(primary, others);
          return true;
        } catch {
          return false;
        }
      },
    });
    DashTableComponent.roadSel.clear();
    this.backdrop.clearRoadSelection();
    this.mergeOpen = false;
    this.showToast(
      this.translateService.instant('DASHBOARD.MERGE_STAGED') as string
    );
  }

  private async pickOutdoorRow(oId: string): Promise<void> {
    await this.jumpToOverlayRow(oId);
    const feats = this.outdoorSelectionFeatures(oId);
    if (feats.length) this.backdrop.selectOutdoor(feats, true);
  }

  /** paginate (DB mode) so the clicked feature's row is on screen, then
   *  highlight + scroll to it. */
  private async jumpToOverlayRow(id: string): Promise<void> {
    const onPage = this.pageRows().some((x) => String(x.id) === id);
    if (!onPage && this.dash.dbMode()) {
      const idx = this.overlayIds.indexOf(id);
      if (idx >= 0) {
        this.page = Math.floor(idx / this.pageSize) + 1;
        await this.fetchDbPage();
      }
    } else if (!onPage) {
      const idx = this.results.findIndex((x) => String(x.id) === id);
      if (idx >= 0) this.page = Math.floor(idx / this.pageSize) + 1;
    }
    this.scrollToRow(id);
  }

  pending(ev: Event): void {
    ev.stopPropagation();
    this.showToast(
      this.translateService.instant('DASHBOARD.PORT_PENDING') as string
    );
  }

  // ── in-dashboard 3D viewer (buildings only — dash-building3d port) ────────
  /** the row whose fullscreen 3D viewer is open (null = closed). */
  view3dRec: DashRecord | null = null;

  openView3D(r: DashRecord, ev: Event): void {
    ev.stopPropagation();
    this.view3dRec = r;
  }

  /** legacy: double-clicking a buildings row also opens the 3D viewer. */
  rowDblClick(r: DashRecord, ev: Event): void {
    if (this.kind !== 'buildings') return;
    this.openView3D(r, ev);
  }

  edit(r: DashRecord, ev: Event): void {
    ev.stopPropagation();
    if (this.kind !== 'buildings') {
      this.pending(ev);
      return;
    }
    this.modalRec = r;
    this.m = {
      id: String(r.id),
      area: String(r.areaCode),
      name: r.name || '',
      nameAr: r.nameAr || '',
      maxH: r.maxH != null ? String(r.maxH) : '',
      floors: this.dash.dbMode() && r.floors != null ? String(r.floors) : '',
      parts: r.parts != null ? String(r.parts) : '',
      lng: String(r.lng),
      lat: String(r.lat),
      category: r.category || '',
      landmark: r.landmark ? '1' : '0',
    };
    // a record with a STAGED (unsaved) edit re-opens with the staged values
    const staged = this.pendingSvc.editPatch('buildings', String(r.id));
    if (staged) {
      if (staged.name != null) this.m.name = staged.name;
      if (staged.nameAr != null) this.m.nameAr = staged.nameAr;
      if (staged.maxH != null) this.m.maxH = String(staged.maxH);
      if (staged.parts != null) this.m.parts = String(staged.parts);
      if (staged.category != null) this.m.category = staged.category;
      if (staged.landmark != null)
        this.m.landmark = staged.landmark ? '1' : '0';
      if (staged.floors !== undefined)
        this.m.floors = staged.floors == null ? '' : String(staged.floors);
    }
    this.modalOpen = true;
    void this.loadModalModel(r);
  }

  /** fetch the stored 3D model for the modal viewer; when it was never
   *  generated, fly the backdrop to the record and extract it from the live
   *  tiles (the same selection machinery), then persist it. */
  private async loadModalModel(r: DashRecord): Promise<void> {
    this.modalModel = null;
    this.modalModelLoading = true;
    const gId = String(r.id);
    let model: BuildingModelDoc | null = await this.cachedModel(gId);
    if (!model) {
      model = await new Promise<BuildingModelDoc | null>((res) => {
        this.backdrop.flyTo(r.lng, r.lat);
        this.backdrop.selectBuildingAt(r.lng, r.lat, res);
      });
      if (model) {
        void this.persistModel(gId, model);
        this.modelCache.set(gId, { ...model, source: 'auto' });
      }
    }
    // the modal may have closed or moved to another record meanwhile
    if (this.modalRec && String(this.modalRec.id) === gId) {
      this.modalModel = model;
      this.modalModelLoading = false;
      this.cdRef.detectChanges();
    }
  }

  /** upsert the auto-generated model once per gId per session. */
  private async persistModel(
    gId: string,
    model: BuildingModelDoc
  ): Promise<void> {
    if (this.savedModelIds.has(gId)) return;
    this.savedModelIds.add(gId);
    await this.dash.saveBuildingModel(gId, model);
  }

  /** stored model via the session cache (one GET per gId). */
  private async cachedModel(
    gId: string
  ): Promise<(BuildingModelDoc & { source: string }) | null> {
    if (this.modelCache.has(gId)) return this.modelCache.get(gId) ?? null;
    const doc = await this.dash.fetchBuildingModel(gId);
    this.modelCache.set(gId, doc);
    return doc;
  }

  /** DB-first yellow (Amjad 2026-07-16: "link it from the database"): the drawn
   *  halo is the STORED model whenever one exists; the tile-derived envelope
   *  only seeds the DB the first time. */
  private async applyDbModel(
    gId: string,
    tileModel: BuildingModelDoc | null
  ): Promise<void> {
    const stored = await this.cachedModel(gId);
    if (stored) {
      this.backdrop.applyStoredModel(stored);
      return;
    }
    if (tileModel) {
      await this.persistModel(gId, tileModel);
      this.modelCache.set(gId, { ...tileModel, source: 'auto' });
    }
  }

  /** "Refresh from Mapbox" (Amjad 2026-07-16): re-extract the model from the
   *  live tiles and overwrite the stored auto copy, keeping the current
   *  viewer content when the extraction finds nothing. */
  async refreshModalModel(): Promise<void> {
    const r = this.modalRec;
    if (!r || this.modalModelLoading) return;
    const gId = String(r.id);
    this.modalModelLoading = true;
    const model = await new Promise<BuildingModelDoc | null>((res) => {
      this.backdrop.flyTo(r.lng, r.lat);
      this.backdrop.selectBuildingAt(r.lng, r.lat, res);
    });
    if (model) {
      this.savedModelIds.delete(gId); // force the re-PUT
      void this.persistModel(gId, model);
      this.modelCache.set(gId, { ...model, source: 'auto' });
    }
    if (this.modalRec && String(this.modalRec.id) === gId) {
      if (model) this.modalModel = model;
      this.modalModelLoading = false;
      this.cdRef.detectChanges();
    }
  }

  /** the height field changed — after a short pause, re-shape the yellow
   *  model to that height and show it as a preview (Amjad 2026-07-17: editing
   *  height = re-importing the model at the new height). */
  onModalHeight(): void {
    if (this.modalHeightTimer) clearTimeout(this.modalHeightTimer);
    this.modalHeightTimer = setTimeout(() => {
      const h = parseFloat(String(this.m.maxH));
      if (isFinite(h) && h > 0) this.modelPreview?.previewAtHeight(h);
    }, 400);
  }

  /** a validated user-designed model was accepted in the viewer — persist it
   *  as an upload (the server keeps it and never auto-overwrites), refresh the
   *  caches + the yellow on the backdrop, then tell the viewer it landed. */
  async onModelImported(model: BuildingModelDoc): Promise<void> {
    const r = this.modalRec;
    if (!r) return;
    const gId = String(r.id);
    let ok = true;
    try {
      await this.dash.uploadBuildingModel(gId, model);
    } catch {
      ok = false;
    }
    if (ok) {
      this.savedModelIds.add(gId); // it is the DB truth now
      this.modelCache.set(gId, { ...model, source: 'upload' });
      this.modalModel = model;
      this.backdrop.applyStoredModel(model);
    }
    this.modelPreview?.importDone(ok);
    this.cdRef.detectChanges();
  }

  /** human «field: old → new» summary for the review dialog. */
  private patchSummary(rec: DashRecord, patch: Partial<DashRecord>): string {
    const t = (k: string): string =>
      this.translateService.instant('DASHBOARD.' + k) as string;
    const out: string[] = [];
    const cmp = (label: string, oldV: unknown, newV: unknown): void => {
      const o = oldV == null || oldV === '' ? '—' : String(oldV);
      const n = newV == null || newV === '' ? '—' : String(newV);
      if (o !== n) out.push(label + ': ' + o + ' → ' + n);
    };
    cmp(t('F_NAME'), rec.name, patch.name);
    cmp(t('TH_NAME_AR'), rec.nameAr, patch.nameAr);
    cmp(t('F_HEIGHT'), rec.maxH, patch.maxH);
    cmp(t('F_FLOORS'), rec.floors ?? '', patch.floors ?? '');
    cmp(t('F_PARTS'), rec.parts ?? 1, patch.parts);
    cmp(t('F_CATEGORY'), rec.category, patch.category);
    cmp(
      t('F_LANDMARK'),
      rec.landmark ? t('YES') : t('NO'),
      patch.landmark ? t('YES') : t('NO')
    );
    return out.join(' · ');
  }

  del(r: DashRecord, ev: Event): void {
    ev.stopPropagation();
    if (this.dash.dbMode()) {
      // staged-save model (Amjad 2026-07-16): the delete queues as a pending
      // change — the topbar Save review is the checkpoint, so no confirm here
      const kind = this.kind;
      const titleKey =
        kind === 'buildings'
          ? 'DASHBOARD.CHG_DEL_BUILDING'
          : kind === 'roads'
          ? 'DASHBOARD.CHG_DEL_ROAD'
          : 'DASHBOARD.CHG_DEL_ITEM';
      this.pendingSvc.stage({
        key: kind + ':delete:' + r.id,
        scope: kind,
        op: 'delete',
        recId: String(r.id),
        icon: 'ti-trash',
        title: (this.translateService.instant(titleKey) as string).replace(
          '{{n}}',
          String(r.id)
        ),
        detail: [r.name, this.dash.areaLabel(r.areaCode)]
          .filter(Boolean)
          .join(' — '),
        apply: () => this.dash.dbDelete(kind, r),
      });
      this.showToast(
        this.translateService.instant('DASHBOARD.STAGED_TOAST') as string
      );
      return;
    }
    const key =
      this.kind === 'buildings'
        ? 'DASHBOARD.CONFIRM_DELETE_BUILDING'
        : 'DASHBOARD.CONFIRM_DELETE_ROW';
    const msg = (this.translateService.instant(key) as string).replace(
      '{{n}}',
      String(r.id)
    );
    if (!confirm(msg)) return;
    this.dash.deleteRecord(this.kind, r);
  }

  addNew(): void {
    if (this.kind !== 'buildings') {
      this.showToast(
        this.translateService.instant('DASHBOARD.PORT_PENDING') as string
      );
      return;
    }
    this.modalRec = null;
    this.m = {
      id: '',
      area: '',
      name: '',
      nameAr: '',
      maxH: '',
      floors: '',
      parts: '',
      lng: '',
      lat: '',
      category: '',
      landmark: '0',
    };
    this.modalOpen = true;
  }

  exportEdits(): void {
    const text = this.dash.exportEditsJson(this.kind);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob([text], { type: 'application/json' })
    );
    a.download =
      this.kind + '_edits_' + new Date().toISOString().slice(0, 10) + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  // ── modal (legacy openRecordModal/saveRecordFromModal, buildings) ─────────
  get modalTitle(): string {
    const key = this.modalRec
      ? 'DASHBOARD.MODAL_EDIT_BUILDING'
      : 'DASHBOARD.MODAL_ADD_BUILDING';
    return (this.translateService.instant(key) as string).replace(
      '{{n}}',
      this.modalRec ? String(this.modalRec.id) : ''
    );
  }

  onModalBg(ev: Event): void {
    if (ev.target === ev.currentTarget) this.closeModal();
  }

  closeModal(): void {
    this.modalOpen = false;
    this.modalRec = null;
    this.modalModel = null;
    this.modalModelLoading = false;
  }

  saveModal(): void {
    const num = (s: string): number | null =>
      s === '' || isNaN(Number(s)) ? null : Number(s);
    if (this.modalRec) {
      const patch: Partial<DashRecord> = {
        maxH: num(this.m.maxH) ?? 0,
        parts: num(this.m.parts) ?? 1,
        name: this.m.name,
        nameAr: this.m.nameAr,
        category: this.m.category,
        landmark: this.m.landmark === '1',
        floors: num(this.m.floors), // null = back to the auto rule
      };
      if (this.dash.dbMode()) {
        // staged-save model: queue the edit; the topbar Save replays it
        const rec = this.modalRec;
        this.pendingSvc.stage({
          key: 'buildings:edit:' + rec.id,
          scope: 'buildings',
          op: 'edit',
          recId: String(rec.id),
          icon: 'ti-pencil',
          title: (
            this.translateService.instant(
              'DASHBOARD.MODAL_EDIT_BUILDING'
            ) as string
          ).replace('{{n}}', String(rec.id)),
          detail: this.patchSummary(rec, patch),
          patch,
          apply: () => this.dash.dbPatchBuilding(rec, patch),
        });
        this.showToast(
          this.translateService.instant('DASHBOARD.STAGED_TOAST') as string
        );
      } else {
        this.dash.patchBuilding(this.modalRec, patch);
      }
      // static fallback only: the browser-local floors override store
      // (DB mode persists floors in the geo_buildings column above)
      if (!this.dash.dbMode()) {
        const f = num(this.m.floors);
        this.dash.setFloorsFor(this.modalRec.id, f);
      }
    } else {
      const lng = num(this.m.lng);
      const lat = num(this.m.lat);
      if (!this.m.area || lng == null || lat == null) {
        alert(
          this.translateService.instant('DASHBOARD.NEED_AREA_COORDS') as string
        );
        return;
      }
      // legacy: blank ID → negative synthetic id
      const id = num(this.m.id) ?? -Date.now();
      const rec: DashRecord = {
        id,
        areaCode: this.m.area,
        name: this.m.name,
        nameAr: this.m.nameAr,
        lng,
        lat,
        maxH: num(this.m.maxH) ?? 0,
        parts: num(this.m.parts) ?? 1,
        category: this.m.category,
        landmark: this.m.landmark === '1',
        floors: num(this.m.floors),
        _src: 'added',
      };
      if (this.dash.dbMode()) {
        // staged-save model: queue the add; the topbar Save replays it
        this.pendingSvc.stage({
          key: 'buildings:add:' + rec.id,
          scope: 'buildings',
          op: 'add',
          recId: String(rec.id),
          icon: 'ti-plus',
          title:
            (this.translateService.instant(
              'DASHBOARD.MODAL_ADD_BUILDING'
            ) as string) + (rec.name ? ' — ' + rec.name : ''),
          detail: this.dash.areaLabel(rec.areaCode),
          rec,
          apply: () => this.dash.dbAddBuilding(rec),
        });
        this.showToast(
          this.translateService.instant('DASHBOARD.STAGED_TOAST') as string
        );
      } else {
        this.dash.addBuilding(rec);
      }
      if (!this.dash.dbMode()) {
        const f = num(this.m.floors);
        if (f != null) this.dash.setFloorsFor(id, f);
      }
    }
    this.closeModal();
  }

  // ── divider drag-resize (legacy .dash-split-divider → --dash-panel-w) ─────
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
