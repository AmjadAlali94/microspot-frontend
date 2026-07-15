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
  Injector,
  OnDestroy,
  OnInit,
  ViewChild,
  ViewEncapsulation,
  effect,
} from '@angular/core';
import { BaseComponent } from '../../../../base/base.component';
import { DashCat, dashCatByKey } from '../../core/dash-cats';
import {
  DashDataService,
  DashKind,
  DashRecord,
  HW_LABELS_EN,
} from '../../services/dash-data.service';
import { DashBackdropService } from '../../services/dash-backdrop.service';
import { DashShellService } from '../../services/dash-shell.service';

const PAGE_SIZE = 50;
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

  kind: DashKind = 'buildings';
  catIdx: number | null = null;
  cat: DashCat | null = null;

  page = 1;
  search = '';
  area = '';
  minH = '';
  maxH = '';
  hwType = '';
  hasName = false;
  isLandmark = false;
  modifiedOnly = false;

  results: DashRecord[] = [];
  loaded = false;
  highlightId: string | null = null;
  areas: { c: string; n: string }[] = [];
  toastMsg = '';

  // DB mode (phase 2): server-side paging state
  private dbTotal = 0;
  private dbPages = 1;
  private dbSeq = 0;

  // buildings record modal (legacy openRecordModal)
  modalOpen = false;
  modalRec: DashRecord | null = null;
  m = {
    id: '',
    area: '',
    name: '',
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
  private backdrop: DashBackdropService;
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(injector: Injector) {
    super(injector);
    this.dash = injector.get(DashDataService);
    this.shell = injector.get(DashShellService);
    this.backdrop = injector.get(DashBackdropService);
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
    this.dash.loadCore();
    if (this.kind === 'roads') void this.dash.loadRoadsMeta();
    this.refresh();
  }

  ngAfterViewInit(): void {
    setTimeout(() => this.backdrop.updatePadding(), 80);
  }

  override ngOnDestroy(): void {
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
      : Math.max(1, Math.ceil(this.total / PAGE_SIZE));
  }
  get startIdx(): number {
    return (this.page - 1) * PAGE_SIZE;
  }
  get endIdx(): number {
    return Math.min(this.startIdx + PAGE_SIZE, this.total);
  }

  pageRows(): DashRecord[] {
    if (this.dash.dbMode()) return this.results; // one server page at a time
    return this.results.slice(this.startIdx, this.startIdx + PAGE_SIZE);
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

  floors(r: DashRecord): number {
    // DB mode: the explicit floors column wins (shared across apps);
    // fallback: the legacy browser-local override + auto rule
    if (this.dash.dbMode() && r.floors != null && r.floors >= 1)
      return r.floors;
    if (this.dash.dbMode())
      return Math.max(1, Math.round((r.maxH || 30) / 3.5));
    return this.dash.floorsFor(r.id, r.maxH);
  }

  hwLabel(i: number | undefined): string {
    return i != null && HW_LABELS_EN[i] != null ? HW_LABELS_EN[i] : '—';
  }

  yesNo(v: string | undefined): string {
    // legacy: bridge/tunnel/oneway render 'Yes' when value === 'T'
    return v === 'T' || v === 'yes'
      ? (this.translateService.instant('DASHBOARD.YES') as string)
      : '—';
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
    const out: DashRecord[] = [];
    for (const b of all) {
      if (this.area && String(b.areaCode) !== this.area) continue;
      if (this.kind === 'buildings') {
        if (minH != null && (b.maxH || 0) < minH) continue;
        if (maxH != null && (b.maxH || 0) > maxH) continue;
        if (this.isLandmark && !b.landmark) continue;
      }
      if (
        this.kind === 'roads' &&
        this.hwType !== '' &&
        String(b.hwIdx) !== this.hwType
      )
        continue;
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

  /** DB mode: one server page with the current filters. */
  private async fetchDbPage(): Promise<void> {
    const seq = ++this.dbSeq;
    try {
      const p = await this.dash.fetchGeoPage(this.kind, this.catIdx, {
        page: this.page - 1,
        size: PAGE_SIZE,
        q: this.search.trim(),
        area: this.area,
        minH: this.minH,
        maxH: this.maxH,
        hwType: this.hwType,
        hasName: this.hasName,
        landmark: this.isLandmark,
        modifiedOnly: this.modifiedOnly,
      });
      if (seq !== this.dbSeq) return; // superseded by a newer request
      this.results = p.rows;
      this.dbTotal = p.totalElements;
      this.dbPages = p.totalPages;
      this.loaded = true;
      if (this.page > this.dbPages) this.page = this.dbPages;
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
    this.backdrop.flyTo(r.lng, r.lat, 15.5);
  }

  openOnMap(r: DashRecord, ev: Event): void {
    ev.stopPropagation();
    this.highlightId = String(r.id);
    this.backdrop.flyTo(r.lng, r.lat, 18, { pitch: 60 });
  }

  pending(ev: Event): void {
    ev.stopPropagation();
    this.showToast(
      this.translateService.instant('DASHBOARD.PORT_PENDING') as string
    );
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
      maxH: r.maxH != null ? String(r.maxH) : '',
      floors: this.dash.dbMode() && r.floors != null ? String(r.floors) : '',
      parts: r.parts != null ? String(r.parts) : '',
      lng: String(r.lng),
      lat: String(r.lat),
      category: r.category || '',
      landmark: r.landmark ? '1' : '0',
    };
    this.modalOpen = true;
  }

  del(r: DashRecord, ev: Event): void {
    ev.stopPropagation();
    const key =
      this.kind === 'buildings'
        ? 'DASHBOARD.CONFIRM_DELETE_BUILDING'
        : 'DASHBOARD.CONFIRM_DELETE_ROW';
    const msg = (this.translateService.instant(key) as string).replace(
      '{{n}}',
      String(r.id)
    );
    if (!confirm(msg)) return;
    if (this.dash.dbMode()) {
      // phase 2: the delete is PERSISTENT — straight to the database
      void this.dash.dbDelete(this.kind, r).then((ok) => {
        if (ok) void this.fetchDbPage();
        else
          this.showToast(
            this.translateService.instant('DASHBOARD.DB_OFFLINE') as string
          );
      });
      return;
    }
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
  }

  saveModal(): void {
    const num = (s: string): number | null =>
      s === '' || isNaN(Number(s)) ? null : Number(s);
    if (this.modalRec) {
      const patch: Partial<DashRecord> = {
        maxH: num(this.m.maxH) ?? 0,
        parts: num(this.m.parts) ?? 1,
        name: this.m.name,
        category: this.m.category,
        landmark: this.m.landmark === '1',
        floors: num(this.m.floors), // null = back to the auto rule
      };
      if (this.dash.dbMode()) {
        // phase 2: the edit is PERSISTENT — straight to the database
        void this.dash.dbPatchBuilding(this.modalRec, patch).then((ok) => {
          if (ok) void this.fetchDbPage();
          else
            this.showToast(
              this.translateService.instant('DASHBOARD.DB_OFFLINE') as string
            );
        });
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
        void this.dash.dbAddBuilding(rec).then((ok) => {
          if (ok) void this.fetchDbPage();
          else
            this.showToast(
              this.translateService.instant('DASHBOARD.DB_OFFLINE') as string
            );
        });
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
        window.innerWidth - left - 80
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
