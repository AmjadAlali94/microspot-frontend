// "Areas" — Dubai areas tab. Reuses the HOME PAGE's own geo hierarchy
// (GeoIndexService + SECTOR_INFO) verbatim — NOT invented names. The map
// drawer already groups areas three levels deep: Sector (SECTOR_INFO real
// names + colours) → District group (shared base name, e.g. WADI AL SAFA, only
// when 2+ communities share it) → Community leaf. This tab shows that exact
// tree inside the standard table (like the Cameras category).
//
// Row click DRAWS the area's boundary on the backdrop map like the home page
// (DashBackdropService.drawBoundary). The chevron toggles expand. Each row has
// an EDIT button (EN name / AR name / draw colour) — edits are in-memory for
// now (the DB slice persists them) and recolour the drawn boundary live.
import {
  AfterViewInit,
  Component,
  ElementRef,
  Injector,
  OnInit,
  ViewChild,
  ViewEncapsulation,
} from '@angular/core';
import { BaseComponent } from '../../../../base/base.component';
import {
  CommunityFeature,
  SECTOR_INFO,
} from '../../../shared-module/models/geo.model';
import { GeoAreasService } from '../../../shared-module/services/geo-areas.service';
import { GeoIndexService } from '../../../map/services/geo-index.service';
import { DashCat, dashCatByKey } from '../../core/dash-cats';
import { DashBackdropService } from '../../services/dash-backdrop.service';
import { DashShellService } from '../../services/dash-shell.service';

/** one tree row — sector / district folder or a community leaf. */
interface AreaNode {
  kind: 'sector' | 'district' | 'community';
  key: string;
  sid: number; // sector number (boundary lookup)
  en: string;
  ar: string;
  color: string; // draw colour (editable)
  depth: number;
  count: number; // communities under a folder; 0 for a leaf
  code: number | null; // community code (leaf only)
  open: boolean;
  children: AreaNode[];
}

@Component({
  selector: 'lib-dash-areas',
  standalone: false,
  templateUrl: './dash-areas.component.html',
  styleUrls: ['./dash-areas.component.scss'],
  encapsulation: ViewEncapsulation.None,
  host: { class: 'dash-cat-host' },
})
export class DashAreasComponent
  extends BaseComponent
  implements OnInit, AfterViewInit
{
  @ViewChild('wrap') wrapRef?: ElementRef<HTMLElement>;

  cat: DashCat | null = dashCatByKey('areas') || null;

  nodes: AreaNode[] = [];
  rows: AreaNode[] = [];
  sectorCount = 0;
  totalCommunities = 0;
  search = '';
  loaded = false;
  selectedKey: string | null = null;

  // edit dialog state
  editing: AreaNode | null = null;
  editEn = '';
  editAr = '';
  editColor = '#F59E0B';

  toastMsg = '';

  shell: DashShellService;
  private backdrop: DashBackdropService;
  private geoIndex: GeoIndexService;
  areasDb: GeoAreasService;
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(injector: Injector) {
    super(injector);
    this.shell = injector.get(DashShellService);
    this.backdrop = injector.get(DashBackdropService);
    this.geoIndex = injector.get(GeoIndexService);
    this.areasDb = injector.get(GeoAreasService);
  }

  ngOnInit(): void {
    void this.load();
  }

  ngAfterViewInit(): void {
    setTimeout(() => this.backdrop.updatePadding(), 80);
  }

  override ngOnDestroy(): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    super.ngOnDestroy();
  }

  private async load(): Promise<void> {
    // same communities.json + path index as the map, plus the DB attributes
    // (names/colours) when the backend answers
    await Promise.all([this.geoIndex.load(), this.areasDb.load()]);
    this.buildTree();
    this.loaded = true;
    this.buildRows();
    this.cdRef.detectChanges();
  }

  /** Build the sector → district → community tree from GeoIndexService. */
  private buildTree(): void {
    const nodes: AreaNode[] = [];
    let total = 0;
    for (const sid of Object.keys(SECTOR_INFO)
      .map(Number)
      .sort((a, b) => a - b)) {
      const info = SECTOR_INFO[sid];
      // DB attributes win over the static defaults (names + draw colour)
      const secRec = this.areasDb.sector(sid);
      const secName = secRec?.nameEn ?? info.name;
      const secNameAr = secRec?.nameAr ?? info.nameAr;
      const secColor = secRec?.color ?? info.color;
      const feats = this.geoIndex.features.filter(
        (f) => Number(f.properties.s) === sid
      );
      total += feats.length;
      const districts = new Map<string, CommunityFeature[]>();
      const loose: CommunityFeature[] = [];
      for (const f of feats) {
        const base = this.geoIndex.path(f.properties.c).groupBase;
        if (base) {
          if (!districts.has(base)) districts.set(base, []);
          districts.get(base)!.push(f);
        } else {
          loose.push(f);
        }
      }
      const children: AreaNode[] = [];
      for (const [base, list] of districts) {
        const kids = list
          .map((f) => this.communityNode(f, sid, secColor, 2))
          .sort((a, b) => a.en.localeCompare(b.en));
        // district swatch: its kids' shared colour when uniform, else sector
        const kidColors = new Set(kids.map((k) => k.color));
        children.push({
          kind: 'district',
          key: 'd' + sid + '-' + base,
          sid,
          en: base,
          ar: this.arBase(kids), // shared Arabic base of the group's communities
          color: kidColors.size === 1 ? kids[0].color : secColor,
          depth: 1,
          count: list.length,
          code: null,
          open: false,
          children: kids,
        });
      }
      for (const f of loose)
        children.push(this.communityNode(f, sid, secColor, 1));
      children.sort((a, b) => a.en.localeCompare(b.en));
      nodes.push({
        kind: 'sector',
        key: 's' + sid,
        sid,
        en: secName,
        ar: secNameAr,
        color: secColor,
        depth: 0,
        count: feats.length,
        code: null,
        open: false,
        children,
      });
    }
    this.nodes = nodes;
    this.sectorCount = nodes.length;
    this.totalCommunities = total;
  }

  private communityNode(
    f: CommunityFeature,
    sid: number,
    color: string,
    depth: number
  ): AreaNode {
    // DB row wins over the static props (names + colour)
    const rec = this.areasDb.area(f.properties.c);
    return {
      kind: 'community',
      key: 'c' + f.properties.c,
      sid,
      en: rec?.nameEn || f.properties.n,
      ar: rec?.nameAr ?? (f.properties.a || ''),
      color: rec?.color ?? color,
      depth,
      count: 0,
      code: f.properties.c,
      open: false,
      children: [],
    };
  }

  /** shared Arabic base of a group — the common prefix of its communities'
   *  Arabic names, trimmed of trailing digits/spaces (WADI AL SAFA 2..7 →
   *  the shared Arabic base "Wadi Al Safa"). Editable afterwards; empty if the names diverge. */
  private arBase(kids: AreaNode[]): string {
    const names = kids.map((k) => k.ar).filter(Boolean);
    if (!names.length) return '';
    let prefix = names[0];
    for (const n of names.slice(1)) {
      let i = 0;
      while (i < prefix.length && i < n.length && prefix[i] === n[i]) i++;
      prefix = prefix.slice(0, i);
      if (!prefix) break;
    }
    return prefix.replace(/[\s\d٠-٩]+$/, '').trim();
  }

  /** download the current tree (with edits) as JSON. */
  exportJson(): void {
    const data = this.nodes.map((s) => ({
      sector: s.sid,
      en: s.en,
      ar: s.ar,
      color: s.color,
      communityCount: s.count,
      children: s.children.map((ch) =>
        ch.kind === 'district'
          ? {
              type: 'district',
              en: ch.en,
              ar: ch.ar,
              color: ch.color,
              communities: ch.children.map((c) => ({
                code: c.code,
                en: c.en,
                ar: c.ar,
                color: c.color,
              })),
            }
          : {
              type: 'community',
              code: ch.code,
              en: ch.en,
              ar: ch.ar,
              color: ch.color,
            }
      ),
    }));
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'dubai-areas.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  /** flatten the tree into visible rows (open-state, or matches while searching). */
  private buildRows(): void {
    const q = this.search.trim().toLowerCase();
    const rows: AreaNode[] = [];
    const walk = (list: AreaNode[]): void => {
      for (const n of list) {
        if (q) {
          if (!this.matches(n, q)) continue;
          rows.push(n);
          if (n.children.length) walk(n.children);
        } else {
          rows.push(n);
          if (n.open && n.children.length) walk(n.children);
        }
      }
    };
    walk(this.nodes);
    this.rows = rows;
  }

  private matches(n: AreaNode, q: string): boolean {
    if (n.kind === 'community') {
      return (
        n.en.toLowerCase().includes(q) ||
        (n.ar && n.ar.includes(this.search.trim())) ||
        String(n.code).includes(q)
      );
    }
    return n.children.some((c) => this.matches(c, q));
  }

  onSearch(v: string): void {
    this.search = v;
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.buildRows();
      this.cdRef.detectChanges();
    }, 180);
  }

  onChevron(n: AreaNode, ev: Event): void {
    ev.stopPropagation();
    if (n.kind === 'community') return;
    n.open = !n.open;
    this.buildRows();
  }

  /** row click → draw this area's boundary on the backdrop (like the home page). */
  onRowClick(n: AreaNode): void {
    let feats: CommunityFeature[];
    if (n.kind === 'sector')
      feats = this.geoIndex.sectorBoundary(String(n.sid));
    else if (n.kind === 'district')
      feats = this.geoIndex.groupBoundary(String(n.sid), n.en);
    else feats = this.geoIndex.areaBoundary(String(n.code));
    if (!feats.length) return;
    const zoom = n.kind === 'sector' ? 10.5 : n.kind === 'district' ? 12 : 13.5;
    this.backdrop.drawBoundary(
      this.geoIndex.displayFeatures(feats),
      n.color,
      this.geoIndex.multiCentroid(feats),
      zoom
    );
    this.selectedKey = n.key;
  }

  // ── edit dialog (EN / AR name + draw colour) ───────────────────────────────
  openEdit(n: AreaNode, ev: Event): void {
    ev.stopPropagation();
    this.editing = n;
    this.editEn = n.en;
    this.editAr = n.ar;
    this.editColor = n.color;
  }

  onColorInput(v: string): void {
    this.editColor = v;
    // live feedback if the edited area is the one currently drawn
    if (this.editing && this.selectedKey === this.editing.key)
      this.backdrop.setBoundaryColor(v);
  }

  async saveEdit(): Promise<void> {
    const n = this.editing;
    if (!n) return;
    const newEn = this.editEn.trim() || n.en;
    const newAr = this.editAr.trim();
    const colorChanged = this.editColor !== n.color;

    // persist to the DATABASE (the home map re-reads these on its next load);
    // offline → the edit stays session-only and the toast says so
    let persisted = true;
    if (this.areasDb.dbMode) {
      if (n.kind === 'sector') {
        persisted = await this.areasDb.saveSector(
          n.sid,
          { nameEn: newEn, nameAr: newAr, color: this.editColor },
          colorChanged // sector colour cascades to its communities
        );
      } else if (n.kind === 'community') {
        persisted = await this.areasDb.saveArea(n.code!, {
          nameEn: newEn,
          nameAr: newAr,
          color: this.editColor,
        });
      } else if (colorChanged) {
        // district = derived group: only its colour persists (per community)
        persisted = await this.areasDb.bulkColor(
          this.leafCodes(n),
          this.editColor
        );
      }
    }

    if (n.kind !== 'district') {
      n.en = newEn;
      n.ar = newAr;
    }
    n.color = this.editColor;
    // sector/district colour cascades down the visible tree
    if (n.children.length && colorChanged) this.cascadeColor(n);
    this.buildRows();
    if (this.selectedKey === n.key) this.backdrop.setBoundaryColor(n.color);
    this.editing = null;
    if (!this.areasDb.dbMode || !persisted)
      this.showToast(
        this.translateService.instant('DASHBOARD.DB_OFFLINE') as string
      );
    this.cdRef.detectChanges();
  }

  private cascadeColor(n: AreaNode): void {
    for (const c of n.children) {
      c.color = n.color;
      if (c.children.length) this.cascadeColor(c);
    }
  }

  /** all community codes under a folder node. */
  private leafCodes(n: AreaNode): number[] {
    const out: number[] = [];
    const walk = (list: AreaNode[]): void => {
      for (const c of list) {
        if (c.kind === 'community' && c.code != null) out.push(c.code);
        if (c.children.length) walk(c.children);
      }
    };
    walk(n.children);
    return out;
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

  cancelEdit(): void {
    this.editing = null;
  }

  trackRow(_: number, n: AreaNode): string {
    return n.key;
  }

  // divider drag — verbatim behaviour of the other category drawers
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
}
