import {
  Component,
  HostListener,
  Injector,
  OnDestroy,
  OnInit,
  effect,
} from '@angular/core';
import { Subscription } from 'rxjs';
import { BaseMapComponent } from '../../core/base/base-map.component';
import { DrawerTreeService } from '../../services/drawer-tree.service';
import {
  GroupLevel,
  SearchRow,
  SearchSection,
  TreeCamRecord,
  TreeNode,
  TreeRowAction,
} from '../../core/models/map-tree.model';
import { EventEmitter, Output } from '@angular/core';

// Smart cameras drawer: real-store tree (6-level group-by, levelKL skip rule),
// full-drawer search mode with source-grouped results (+ Nominatim places),
// count row, collapse-all, resize handle. Port of the legacy drawer shell
// (map.html 119-184) + _ct wiring (map-main.js). Grid view / filter panel /
// height-scan are NOT ported (DECOMPOSITION D2).
@Component({
  selector: 'app-cameras-drawer',
  templateUrl: './cameras-drawer.component.html',
  styleUrls: ['./cameras-drawer.component.scss'],
  standalone: false,
})
export class CamerasDrawerComponent
  extends BaseMapComponent
  implements OnInit, OnDestroy
{
  @Output() camPlay = new EventEmitter<TreeCamRecord>();
  @Output() treeAction = new EventEmitter<TreeRowAction>();
  @Output() placePick = new EventEmitter<{ lng: number; lat: number }>();
  @Output() networkToggle = new EventEmitter<void>();
  /** building-mode play button (2a: shell shows the honest 2b toast) */
  @Output() stagePlay = new EventEmitter<{ floor: number; idx: number }>();

  rows: TreeNode[] = [];
  sections: SearchSection[] = [];
  total = 0;
  groupMenuOpen = false;

  private treeService: DrawerTreeService;
  private storeSub: Subscription | null = null;
  private ready = false;
  private roadsIdxKicked = false;
  private placesRows: SearchRow[] = [];
  private placesLoading = false;
  private lastPlacesQ = ''; // guard: one Nominatim lookup per query value
  private resizing = false;
  private destroyed = false;

  constructor(injector: Injector) {
    super(injector);
    this.treeService = injector.get(DrawerTreeService);
    // signals → recompute (registered in the constructor per §12)
    effect(() => {
      // read every signal the render depends on
      this.drawerStore.open();
      this.drawerStore.searchMode();
      this.drawerStore.query();
      this.drawerStore.groupSel();
      this.drawerStore.openKeys();
      this.drawerStore.closedKeys();
      this.drawerStore.noDefaults();
      this.drawerStore.stageMode(); // building mode swaps the body (v1091)
      this.recompute();
    });
  }

  ngOnInit(): void {
    void this.treeService.prepare().then(() => {
      this.ready = true;
      this.recompute();
    });
    this.storeSub = this.cameraStore.changed$.subscribe(() => this.recompute());
  }

  override ngOnDestroy(): void {
    this.destroyed = true;
    if (this.storeSub) this.storeSub.unsubscribe();
    document.body.classList.remove('drawer-open', 'dr-resizing');
    super.ngOnDestroy();
  }

  // ── render pipeline ────────────────────────────────────────────────────────
  private recompute(): void {
    if (!this.ready || this.destroyed) return;
    document.body.classList.toggle('drawer-open', this.drawerStore.open());
    const cams = this.treeService.flatten();
    this.total = cams.length;
    const q = this.drawerStore.query().trim().toLowerCase();
    if (q) {
      this.kickLookups(q);
      const sections = this.treeService.search(q);
      if (this.placesRows.length || this.placesLoading) {
        sections.push({
          title: this.getWordTranslate('MAP.SEARCH_SECTION.MAP_RESULTS'),
          count: this.placesLoading ? null : this.placesRows.length,
          loading: this.placesLoading,
          rows: this.placesRows,
        });
      }
      this.sections = sections;
      this.rows = [];
    } else {
      this.sections = [];
      const bigFleet = cams.length > 20000;
      const nodes = this.treeService.buildNodes(
        cams,
        this.drawerStore.groupSel(),
        (key, depth) => this.drawerStore.isFolderOpen(key, depth, bigFleet)
      );
      this.rows = this.treeService.visibleRows(nodes.map((n) => n.node));
    }
    this.cdRef.detectChanges();
  }

  /** lazy roads index + debounced Nominatim places for the current query.
   *  One lookup per query VALUE — without the guard, the resolve→recompute
   *  cycle would re-hit Nominatim forever while a query is held (legacy
   *  _ctQueuePlaces only fires per input event). Stale results are cleared
   *  when the query changes (legacy `_ctPlaces.q === q ? items : []`). */
  private kickLookups(q: string): void {
    if (!this.roadsIdxKicked) {
      this.roadsIdxKicked = true;
      void this.geoDatasets.loadRoadsIndex().then(() => this.recompute());
    }
    if (q === this.lastPlacesQ) return;
    this.lastPlacesQ = q;
    this.placesRows = [];
    if (q.length < 3) {
      // legacy _ctQueuePlaces: too short → no section, no spinner
      this.placesLoading = false;
      return;
    }
    this.placesLoading = true;
    void this.placeSearch.search(q, { limit: 6 }).then((hits) => {
      if (this.lastPlacesQ !== q || this.destroyed) return; // query moved on
      if (hits === null) {
        // failed lookup for the STILL-current query → clear the spinner
        // (legacy sets loading:false on fetch failure)
        this.placesLoading = false;
        this.recompute();
        return;
      }
      this.placesLoading = false;
      this.placesRows = hits.map((p) => ({
        label: [p.name, p.ctx].filter(Boolean).join(', '),
        icon: 'ti-world-search',
        action: { kind: 'place', lng: p.lon, lat: p.lat },
      }));
      this.recompute();
    });
  }

  // ── header / toolbar ───────────────────────────────────────────────────────
  close(): void {
    this.drawerStore.toggleOpen();
  }
  onNetToggle(): void {
    this.drawerStore.networkOn.update((v) => !v);
    this.networkToggle.emit();
  }
  collapseAll(): void {
    this.drawerStore.collapseAll();
  }
  toggleGroupMenu(ev: MouseEvent): void {
    ev.stopPropagation();
    this.groupMenuOpen = !this.groupMenuOpen;
  }
  onLevelToggle(l: GroupLevel): void {
    let sel = this.drawerStore.groupSel().slice();
    if (sel.indexOf(l) >= 0) {
      if (sel.length > 1) sel = sel.filter((x) => x !== l);
    } else {
      sel = sel.concat([l]);
    }
    this.drawerStore.setGroupSel(sel);
  }

  @HostListener('document:click', ['$event'])
  onDocClick(ev: MouseEvent): void {
    if (
      this.groupMenuOpen &&
      !(ev.target as HTMLElement).closest('.ct-group-wrap')
    ) {
      this.groupMenuOpen = false;
      this.cdRef.detectChanges();
    }
  }

  // ── search ────────────────────────────────────────────────────────────────
  onSearchInput(ev: Event): void {
    this.drawerStore.setQuery((ev.target as HTMLInputElement).value || '');
  }
  onSearchKey(ev: KeyboardEvent): void {
    if (ev.key === 'Escape') this.drawerStore.exitSearch();
  }
  clearSearch(): void {
    this.drawerStore.exitSearch();
  }

  // ── rows ──────────────────────────────────────────────────────────────────
  onToggleRow(e: { key: string; depth: number }): void {
    const cams = this.total;
    this.drawerStore.toggleFolder(e.key, e.depth, cams > 20000);
  }
  onSearchPick(r: SearchRow): void {
    const a = r.action;
    if (a.kind === 'cam') this.camPlay.emit(a.cam);
    else if (a.kind === 'place')
      this.placePick.emit({ lng: a.lng, lat: a.lat });
    else this.treeAction.emit(a);
  }

  // ── resize handle (280–720px, writes --drawer-width like the legacy) ──────
  onResizeStart(ev: MouseEvent): void {
    ev.preventDefault();
    this.resizing = true;
    document.body.classList.add('dr-resizing');
    const move = (e: MouseEvent) => {
      if (!this.resizing) return;
      const w = Math.max(280, Math.min(720, e.clientX - 16));
      document.documentElement.style.setProperty('--drawer-width', w + 'px');
    };
    const up = () => {
      this.resizing = false;
      document.body.classList.remove('dr-resizing');
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
    };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  }
}
