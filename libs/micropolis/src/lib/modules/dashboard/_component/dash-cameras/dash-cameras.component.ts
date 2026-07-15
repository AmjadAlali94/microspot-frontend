// Cameras admin — legacy renderCamerasAdmin (dashboard.js 680-1600):
// filter bar (search + Area/Building/Floor + Add camera), result bar with
// the Group-by dropdown (Sector/District/Area/Type/Building/Floor, default
// Area › Building › Floor), and the collapsible grouped table
// (Name/Building/Area/Floor + gear/pencil/trash). Road cameras skip
// district/type/floor and use the road name at the building level (v813).
// Gear/pencil target the plan-editor flows (map system) — pending toast for
// now; delete works against the shared camera store.
import {
  Component,
  HostListener,
  Injector,
  OnDestroy,
  OnInit,
  ViewEncapsulation,
} from '@angular/core';
import { BaseComponent } from '../../../../base/base.component';
import { CameraStoreService } from '../../../shared-module/services/camera-store.service';
import { CameraRecord } from '../../../camera-wizard/core/models/camera.model';
import { GeoIndexService } from '../../../map/services/geo-index.service';
import { dashCatByKey, DashCat } from '../../core/dash-cats';
import { DashDataService } from '../../services/dash-data.service';
import { DashBackdropService } from '../../services/dash-backdrop.service';
import { DashShellService } from '../../services/dash-shell.service';

interface CamRow {
  id: string;
  name: string;
  road: boolean;
  gId?: string;
  floor?: number;
  buildingName: string;
  areaCode: string;
  lng?: number;
  lat?: number;
}

type TblRow =
  | {
      grp: true;
      key: string;
      label: string;
      count: number;
      depth: number;
      open: boolean;
    }
  | { grp: false; cam: CamRow; depth: number };

/** legacy CAM_GROUP_ORDER + CAM_GROUP_LEVELS (icons verbatim) */
const GROUP_ORDER = [
  'sector',
  'district',
  'area',
  'type',
  'building',
  'floor',
] as const;
type GroupLevel = (typeof GROUP_ORDER)[number];
const LEVEL_META: Record<GroupLevel, { icon: string; labelKey: string }> = {
  sector: { icon: 'ti-stack-2', labelKey: 'DASHBOARD.LVL_SECTOR' },
  district: { icon: 'ti-folders', labelKey: 'DASHBOARD.LVL_DISTRICT' },
  area: { icon: 'ti-map-pin', labelKey: 'DASHBOARD.LVL_AREA' },
  type: { icon: 'ti-category', labelKey: 'DASHBOARD.LVL_TYPE' },
  building: { icon: 'ti-building', labelKey: 'DASHBOARD.LVL_BUILDING' },
  floor: { icon: 'ti-stairs', labelKey: 'DASHBOARD.LVL_FLOOR' },
};

@Component({
  selector: 'lib-dash-cameras',
  standalone: false,
  templateUrl: './dash-cameras.component.html',
  styleUrls: ['./dash-cameras.component.scss'],
  encapsulation: ViewEncapsulation.None,
  host: { class: 'dash-cat-host' },
})
export class DashCamerasComponent
  extends BaseComponent
  implements OnInit, OnDestroy
{
  readonly GROUP_ORDER = GROUP_ORDER;
  readonly LEVEL_META = LEVEL_META;
  cat: DashCat | null = dashCatByKey('cameras') || null;

  search = '';
  area = '';
  building = '';
  floor = '';
  groupSel: GroupLevel[] = ['area', 'building', 'floor'];
  menuOpen = false;

  cams: CamRow[] = [];
  rows: TblRow[] = [];
  total = 0;
  areas: { c: string; n: string }[] = [];
  buildings: { gId: string; name: string }[] = [];
  floors = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  toastMsg = '';

  private open = new Set<string>();
  private autoExpand = true;
  dash: DashDataService;
  shell: DashShellService;
  private backdrop: DashBackdropService;
  private cameraStore: CameraStoreService;
  private geoIndex: GeoIndexService;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(injector: Injector) {
    super(injector);
    this.dash = injector.get(DashDataService);
    this.shell = injector.get(DashShellService);
    this.backdrop = injector.get(DashBackdropService);
    this.cameraStore = injector.get(CameraStoreService);
    this.geoIndex = injector.get(GeoIndexService);
  }

  ngOnInit(): void {
    this.dash.loadCore();
    void this.geoIndex.load().then(() => this.recollect());
    void this.cameraStore.boot().then(() => this.recollect());
    // building names resolve once buildings-by-area lands
    const iv = setInterval(() => {
      if (this.dash.countBuildings() != null) {
        clearInterval(iv);
        this.recollect();
      }
    }, 300);
    setTimeout(() => clearInterval(iv), 15000);
    setTimeout(() => this.backdrop.updatePadding(), 80);
    this.recollect();
  }

  override ngOnDestroy(): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    super.ngOnDestroy();
  }

  /** legacy collectAllCameras: the store enriched with building/area info. */
  private collect(): CamRow[] {
    const out: CamRow[] = [];
    for (const c of this.cameraStore.list() as CameraRecord[]) {
      const road =
        String(c.kind || '')
          .toLowerCase()
          .indexOf('road') >= 0;
      if (road) {
        out.push({
          id: c.id,
          name: c.name || c.id,
          road: true,
          // legacy: the road name doubles as the "building" label; the raw
          // registry fallback is 'Road #<rId>'
          buildingName: c.roadName || (c.rId != null ? 'Road #' + c.rId : ''),
          areaCode: String(c.areaCode ?? ''),
          lng: c.lng,
          lat: c.lat,
        });
      } else {
        const b = c.gId != null ? this.dash.buildingByGId(c.gId) : undefined;
        out.push({
          id: c.id,
          name: c.name || c.id,
          road: false,
          gId: c.gId != null ? String(c.gId) : undefined,
          floor: c.floor,
          buildingName: b?.name || (c.gId != null ? '#' + c.gId : ''),
          areaCode: b?.areaCode || '',
          lng: b?.lng,
          lat: b?.lat,
        });
      }
    }
    return out;
  }

  recollect(): void {
    this.areas = this.dash.areasSorted();
    this.cams = this.collect();
    // buildings dropdown: only buildings that HAVE cameras, sorted by name
    const seen = new Map<string, string>();
    for (const c of this.cams)
      if (!c.road && c.gId && !seen.has(c.gId)) seen.set(c.gId, c.buildingName);
    this.buildings = [...seen.entries()]
      .map(([gId, name]) => ({ gId, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
    this.rebuild();
    this.cdRef.detectChanges();
  }

  onFilterChange(): void {
    this.autoExpand = true;
    this.rebuild();
  }

  /** legacy applyCamFilter + groupRec — filter, group, flatten. */
  private rebuild(): void {
    const q = this.search.trim().toLowerCase();
    const filtered = this.cams.filter((c) => {
      if (q && c.name.toLowerCase().indexOf(q) < 0) return false;
      if (this.area && String(c.areaCode) !== this.area) return false;
      if (this.building && String(c.gId) !== this.building) return false;
      if (this.floor && String(c.floor) !== this.floor) return false;
      return true;
    });
    this.total = filtered.length;
    const sel = GROUP_ORDER.filter((l) => this.groupSel.includes(l));
    const rows: TblRow[] = [];
    if (!sel.length) {
      for (const c of [...filtered].sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true })
      ))
        rows.push({ grp: false, cam: c, depth: 0 });
    } else {
      this.groupInto(rows, filtered, sel, 0, '');
    }
    this.rows = rows;
    this.autoExpand = false;
  }

  /** legacy groupRec with the v813 skip-ahead: road cams skip
   *  district/type/floor and use the road name at the building level. */
  private groupInto(
    out: TblRow[],
    cams: CamRow[],
    levels: GroupLevel[],
    li: number,
    path: string
  ): void {
    if (li >= levels.length) {
      for (const c of [...cams].sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true })
      ))
        out.push({ grp: false, cam: c, depth: li });
      return;
    }
    const lvl = levels[li];
    const buckets = new Map<string, { label: string; cams: CamRow[] }>();
    const skipped: CamRow[] = [];
    for (const c of cams) {
      const kl = this.levelKey(c, lvl);
      if (!kl) {
        skipped.push(c);
        continue;
      }
      const b = buckets.get(kl.key) || { label: kl.label, cams: [] };
      b.cams.push(c);
      buckets.set(kl.key, b);
    }
    // cameras the level does not apply to fall through to the NEXT level
    if (skipped.length) this.groupInto(out, skipped, levels, li + 1, path);
    const sorted = [...buckets.entries()].sort((a, b) =>
      a[1].label.localeCompare(b[1].label, undefined, { numeric: true })
    );
    for (const [key, b] of sorted) {
      const gk = path + '|' + lvl + ':' + key;
      if (this.autoExpand) this.open.add(gk);
      const isOpen = this.open.has(gk);
      out.push({
        grp: true,
        key: gk,
        label: b.label,
        count: b.cams.length,
        depth: li,
        open: isOpen,
      });
      if (isOpen) this.groupInto(out, b.cams, levels, li + 1, gk);
    }
  }

  private levelKey(
    c: CamRow,
    lvl: GroupLevel
  ): { key: string; label: string } | null {
    switch (lvl) {
      case 'sector': {
        const f = this.geoIndex.areaBoundary(c.areaCode)[0];
        const s = f ? String(f.properties.s) : '';
        if (!s) return null;
        return { key: s, label: this.geoIndex.sectorName(s) };
      }
      case 'district': {
        if (c.road) return null; // v813: road cams skip district
        const name = this.dash.areaLabel(c.areaCode);
        if (!name || name.startsWith('#')) return null;
        const base = this.geoIndex.baseName(name);
        return { key: base, label: base };
      }
      case 'area': {
        if (!c.areaCode) return null;
        return {
          key: String(c.areaCode),
          label: this.dash.areaLabel(c.areaCode),
        };
      }
      case 'type': {
        if (c.road)
          return {
            key: 'roads',
            label: this.translateService.instant(
              'DASHBOARD.TYPE_ROADS'
            ) as string,
          };
        return {
          key: 'buildings',
          label: this.translateService.instant(
            'DASHBOARD.TYPE_BUILDINGS'
          ) as string,
        };
      }
      case 'building': {
        // road cams use the road name at this level (legacy v815)
        if (c.road)
          return c.buildingName
            ? { key: 'r:' + c.buildingName, label: c.buildingName }
            : null;
        return { key: 'b:' + (c.gId || c.buildingName), label: c.buildingName };
      }
      case 'floor': {
        if (c.road || c.floor == null) return null; // road cams skip floor
        // group header shows the long form: 'Ground (G)' / 'Floor n'
        return { key: String(c.floor), label: this.floorOption(c.floor) };
      }
    }
  }

  floorLabel(f: number | undefined): string {
    if (f == null) return '';
    if (f === 1) return 'G'; // legacy: floor 1 renders as Ground everywhere
    return String(f);
  }

  floorOption(f: number): string {
    if (f === 1)
      return this.translateService.instant('DASHBOARD.GROUND_G') as string;
    return (
      this.translateService.instant('DASHBOARD.FLOOR_N') as string
    ).replace('{{n}}', String(f));
  }

  toggleGroup(row: TblRow): void {
    if (!row.grp) return;
    if (this.open.has(row.key)) this.open.delete(row.key);
    else this.open.add(row.key);
    this.rebuild();
  }

  trackRow(i: number, r: TblRow): string {
    return r.grp ? r.key : 'c:' + r.cam.id;
  }

  // ── group-by menu (legacy renderCamGroupBar/_syncCamGroupUI) ──────────────
  get groupSummary(): string {
    const sel = GROUP_ORDER.filter((l) => this.groupSel.includes(l));
    if (!sel.length)
      return this.translateService.instant('DASHBOARD.GROUP_NONE') as string;
    return sel
      .map(
        (l) => this.translateService.instant(LEVEL_META[l].labelKey) as string
      )
      .join(' › ');
  }

  isLevelOn(lvl: GroupLevel): boolean {
    return this.groupSel.includes(lvl);
  }

  toggleMenu(ev: Event): void {
    ev.stopPropagation();
    this.menuOpen = !this.menuOpen;
  }

  toggleLevel(lvl: GroupLevel, ev: Event): void {
    ev.stopPropagation(); // legacy: the menu stays open while ticking
    if (this.groupSel.includes(lvl))
      this.groupSel = this.groupSel.filter((l) => l !== lvl);
    else this.groupSel = [...this.groupSel, lvl];
    this.autoExpand = true;
    this.rebuild();
  }

  clearLevels(ev: Event): void {
    ev.stopPropagation();
    this.groupSel = [];
    this.autoExpand = true;
    this.rebuild();
  }

  @HostListener('document:click')
  onDocClick(): void {
    if (this.menuOpen) {
      this.menuOpen = false;
      this.cdRef.detectChanges();
    }
  }

  // ── row actions ────────────────────────────────────────────────────────────
  rowClick(c: CamRow): void {
    if (c.lng == null || c.lat == null) return;
    this.backdrop.flyTo(c.lng, c.lat, 17.5); // legacy flyToCameraAndPlay pose
  }

  pending(ev: Event): void {
    ev.stopPropagation();
    this.showToast(
      this.translateService.instant('DASHBOARD.PORT_PENDING') as string
    );
  }

  del(c: CamRow, ev: Event): void {
    ev.stopPropagation();
    const msg = (
      this.translateService.instant('DASHBOARD.CONFIRM_DELETE_CAMERA') as string
    ).replace('{{n}}', c.name);
    if (!confirm(msg)) return;
    this.cameraStore.deleteCamera(c.id);
    this.recollect();
  }

  addCamera(): void {
    void this.router.navigateByUrl(this.Client.cameraWizard());
  }

  // divider drag — same behaviour as the map-data tables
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
