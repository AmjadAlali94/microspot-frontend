// «فيك كاميرا» — the dummy YouTube fleet, database-backed (Amjad
// 2026-07-14). Server-paged table over GET /api/v1/fake-cameras; delete goes
// straight to the database, so the camera disappears from the home map on
// its next load. Same floating glass drawer look as the other categories.
import {
  AfterViewInit,
  Component,
  ElementRef,
  Injector,
  OnDestroy,
  OnInit,
  ViewChild,
  ViewEncapsulation,
} from '@angular/core';
import { BaseComponent } from '../../../../base/base.component';
import {
  FakeCameraRow,
  FakeCameraService,
} from '../../../shared-module/services/fake-camera.service';
import { GeoDatasetsService } from '../../../shared-module/services/geo-datasets.service';
import { DashCat, dashCatByKey } from '../../core/dash-cats';
import { DashDataService } from '../../services/dash-data.service';
import { DashBackdropService } from '../../services/dash-backdrop.service';
import { DashShellService } from '../../services/dash-shell.service';

const PAGE_SIZE = 50;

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

  cat: DashCat | null = dashCatByKey('fake-cameras') || null;

  page = 1; // UI is 1-based; the API is 0-based
  search = '';
  area = '';
  rows: FakeCameraRow[] = [];
  totalElements = 0;
  totalPages = 1;
  loaded = false;
  offline = false;
  areas: { c: string; n: string }[] = [];
  toastMsg = '';

  api: FakeCameraService;
  dash: DashDataService;
  shell: DashShellService;
  private backdrop: DashBackdropService;
  private geoDatasets: GeoDatasetsService;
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
  }

  ngOnInit(): void {
    this.dash.loadCore(); // area names + building index for the Place column
    void this.geoDatasets.loadRoadsIndex().catch(() => undefined); // road names
    this.api.loadCount();
    void this.fetchPage();
  }

  ngAfterViewInit(): void {
    setTimeout(() => this.backdrop.updatePadding(), 80);
  }

  override ngOnDestroy(): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    super.ngOnDestroy();
  }

  get startIdx(): number {
    return (this.page - 1) * PAGE_SIZE;
  }
  get endIdx(): number {
    return Math.min(this.startIdx + PAGE_SIZE, this.totalElements);
  }

  private async fetchPage(): Promise<void> {
    const seq = ++this.reqSeq;
    try {
      const p = await this.api.page(
        this.page - 1,
        PAGE_SIZE,
        this.search.trim(),
        this.area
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
    this.areas = this.dash.areasSorted();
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

  async del(r: FakeCameraRow, ev: Event): Promise<void> {
    ev.stopPropagation();
    const msg = (
      this.translateService.instant('DASHBOARD.CONFIRM_DELETE_CAMERA') as string
    ).replace('{{n}}', r.name + ' (' + r.id + ')');
    if (!confirm(msg)) return;
    const ok = await this.api.remove(r.id);
    if (!ok) {
      this.showToast(
        this.translateService.instant('DASHBOARD.DB_OFFLINE') as string
      );
      return;
    }
    // the row is gone from the DATABASE — the home map loses it on its
    // next load; refresh this page in place
    void this.fetchPage();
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
