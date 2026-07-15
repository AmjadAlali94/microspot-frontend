// Cameras table screen — Angular port of the legacy dashboard.js cameras pane:
// collectAllCameras enrichment, the cam-group-menu multi-level grouping
// (groupRec/renderLevel v815: each camera advances to its next APPLICABLE
// level — road cameras skip Type/Floor), live search re-filter, row actions.
import {
  Component,
  HostListener,
  Injector,
  OnDestroy,
  OnInit,
  ViewEncapsulation,
} from '@angular/core';
import { BaseComponent } from '../../../../base/base.component';
import * as SLUGS from '../../../../config/slugs';
import { CameraStoreService } from '../../../shared-module/services/camera-store.service';
import { GeoDatasetsService } from '../../../shared-module/services/geo-datasets.service';
import { CameraRecord } from '../../../camera-wizard/core/models/camera.model';
import {
  CamRow,
  GroupLevel,
  GROUP_DEFAULT,
  GROUP_LEVELS,
  GROUP_ORDER,
  RenderEntry,
} from '../../core/models/cameras-table.model';

@Component({
  selector: 'lib-cameras-table',
  standalone: false,
  templateUrl: './cameras-table.component.html',
  styleUrls: ['./cameras-table.component.scss'],
  encapsulation: ViewEncapsulation.None,
})
export class CamerasTableComponent
  extends BaseComponent
  implements OnInit, OnDestroy
{
  store: CameraStoreService;
  geo: GeoDatasetsService;

  readonly levels = GROUP_LEVELS;

  search = '';
  groupSel: GroupLevel[] = GROUP_DEFAULT.slice();
  menuOpen = false;

  total = 0;
  filteredCount = 0;
  entries: RenderEntry[] = [];

  /** Collapse state — keys the user closed (default expanded, so new groups
      from live store changes arrive open, like the legacy auto-open init). */
  private closed = new Set<string>();
  private allRows: CamRow[] = [];
  /** gId → display meta (legacy _camBuildingIndex over buildings-by-area). */
  private bIdx: Record<string, { name: string; areaCode: string }> = {};

  constructor(injector: Injector) {
    super(injector);
    this.store = injector.get(CameraStoreService);
    this.geo = injector.get(GeoDatasetsService);
  }

  override ngOnInit(): void {
    super.ngOnInit();
    void this.store.boot(); // server-wins pull (retries while the engine boots)
    // BehaviorSubject → fires immediately with the localStorage mirror.
    this.subscription = this.store.changed$.subscribe(() => this.rebuildRows());
    // group labels are resolved via instant() at render time — re-render on switch
    this.subscription.add(
      this.translateService.onLangChange.subscribe(() => this.rebuildRows())
    );
    // building/area display names (also loads the community-name table)
    void this.geo.loadBuildings().then((flat) => {
      const idx: Record<string, { name: string; areaCode: string }> = {};
      for (const b of flat) idx[b.gId] = { name: b.name, areaCode: b.areaCode };
      this.bIdx = idx;
      this.rebuildRows();
    });
  }

  /* ── enrichment (legacy collectAllCameras) ── */

  private rebuildRows(): void {
    const cams = this.store.list();
    this.total = cams.length;
    this.allRows = cams.map((c) => this.enrich(c));
    this.render();
  }

  private enrich(c: CameraRecord): CamRow {
    const isRoad = String(c.kind || '')
      .toLowerCase()
      .includes('road');
    let placeName: string;
    let areaCode: string;
    if (isRoad) {
      // road cameras carry their own areaCode + roadName from save time
      placeName =
        c.roadName ||
        (this.translateService.instant('CAMERAS_TABLE.ROAD_N', {
          n: c.rId != null ? c.rId : '?',
        }) as string);
      areaCode = c.areaCode || '';
    } else {
      const meta = this.bIdx[String(c.gId)];
      placeName = (meta && meta.name) || '#' + c.gId;
      areaCode = (meta && meta.areaCode) || '';
    }
    const areaLabel = areaCode ? this.geo.areaLabel(areaCode) : '—';
    const floorLabel = isRoad
      ? ''
      : Number(c.floor) === 1
      ? (this.translateService.instant('CAMERAS_TABLE.GROUND_FLOOR') as string)
      : (this.translateService.instant('CAMERAS_TABLE.FLOOR_N', {
          n: c.floor,
        }) as string);
    const place = isRoad
      ? placeName + ' · ' + areaLabel
      : placeName + ' · ' + floorLabel;
    const url = String(c.rtsp || '').trim();
    const streamKind = !url
      ? ('none' as const)
      : /youtube\.com|youtu\.be/i.test(url)
      ? ('youtube' as const)
      : ('rtsp' as const);
    const name = c.name || 'Camera';
    return {
      cam: c,
      isRoad,
      name,
      placeName,
      areaCode,
      areaLabel,
      floorLabel,
      place,
      streamKind,
      haystack: (
        name +
        ' ' +
        placeName +
        ' ' +
        areaLabel +
        ' ' +
        floorLabel
      ).toLowerCase(),
    };
  }

  /* ── grouping (legacy levelKL + groupRec/renderLevel, v815 skip rule) ── */

  private levelKL(
    r: CamRow,
    level: GroupLevel
  ): { key: string; label: string } | null {
    switch (level) {
      case 'area':
        return { key: 'A' + (r.areaCode || '—'), label: r.areaLabel };
      case 'type':
        // v813: road cams don't need a "Roads" folder — the road-name node
        // already makes the placement obvious.
        if (r.isRoad) return null;
        return r.cam.gId != null && r.cam.gId !== ''
          ? {
              key: 'Tbuildings',
              label: this.translateService.instant(
                'CAMERAS_TABLE.TYPE_BUILDINGS'
              ) as string,
            }
          : {
              key: 'Toutdoor',
              label: this.translateService.instant(
                'CAMERAS_TABLE.TYPE_OUTDOOR'
              ) as string,
            };
      case 'building':
        // v749: for road cameras this level is the ROAD (street name)
        if (r.isRoad) {
          return {
            key: 'R' + String(r.cam.rId != null ? r.cam.rId : r.placeName),
            label: r.placeName,
          };
        }
        return { key: 'B' + String(r.cam.gId), label: r.placeName };
      case 'floor':
        if (r.isRoad) return null; // v813: roads attach directly to the road
        return {
          key: 'F' + String(r.cam.gId) + '|' + String(r.cam.floor),
          label: r.floorLabel,
        };
    }
  }

  private render(): void {
    const q = this.search.trim().toLowerCase();
    const rows = q
      ? this.allRows.filter((r) => r.haystack.includes(q))
      : this.allRows.slice();
    this.filteredCount = rows.length;
    const active = GROUP_ORDER.filter((k) => this.groupSel.includes(k));
    const out: RenderEntry[] = [];
    if (!active.length) {
      this.pushCamRows(rows, 0, out); // flat list, sorted by name
    } else {
      this.renderLevel(rows, active, 0, '', 0, out);
    }
    this.entries = out;
  }

  /** Recursive port of the legacy groupRec + renderLevel pair: bucket each
      camera by its NEXT applicable level (skipping the ones that return
      null), emit folder rows, descend while open. */
  private renderLevel(
    list: CamRow[],
    levels: GroupLevel[],
    li: number,
    parentKey: string,
    depth: number,
    out: RenderEntry[]
  ): void {
    const buckets = new Map<
      string,
      { label: string; items: CamRow[]; atLevel: number }
    >();
    const leafs: CamRow[] = [];
    for (const r of list) {
      let found: { key: string; label: string } | null = null;
      let foundLi = -1;
      for (let k = li; k < levels.length; k++) {
        const kl = this.levelKL(r, levels[k]);
        if (kl) {
          found = kl;
          foundLi = k;
          break;
        }
      }
      if (!found) {
        leafs.push(r);
        continue;
      }
      const fullKey = parentKey + '/' + found.key;
      let b = buckets.get(fullKey);
      if (!b) {
        b = { label: found.label, items: [], atLevel: foundLi };
        buckets.set(fullKey, b);
      }
      b.items.push(r);
    }
    const nodes = [...buckets.entries()].map(([key, b]) => ({ key, ...b }));
    nodes.sort((x, y) =>
      (x.label || '').localeCompare(y.label || '', undefined, {
        numeric: true,
      })
    );
    for (const n of nodes) {
      const open = !this.closed.has(n.key);
      out.push({
        kind: 'group',
        depth,
        key: n.key,
        label: n.label,
        count: n.items.length,
        open,
      });
      if (!open) continue;
      if (n.atLevel + 1 < levels.length) {
        const before = out.length;
        this.renderLevel(n.items, levels, n.atLevel + 1, n.key, depth + 1, out);
        if (out.length === before) this.pushCamRows(n.items, depth + 1, out);
      } else {
        this.pushCamRows(n.items, depth + 1, out);
      }
    }
    if (leafs.length) this.pushCamRows(leafs, depth, out);
  }

  private pushCamRows(list: CamRow[], depth: number, out: RenderEntry[]): void {
    const sorted = list
      .slice()
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    for (const row of sorted) out.push({ kind: 'cam', depth, row });
  }

  /* ── toolbar handlers ── */

  onSearch(v: string): void {
    this.search = v;
    this.render();
  }

  addCamera(): void {
    void this.router.navigate(['/', SLUGS.CAMERA_WIZARD]);
  }

  /* ── group-by menu (legacy toggleCamGroupMenu / toggleCamGroupLevel) ── */

  get groupSummary(): string {
    const active = GROUP_ORDER.filter((k) => this.groupSel.includes(k));
    if (!active.length) {
      return this.translateService.instant('CAMERAS_TABLE.GROUP_NONE');
    }
    return active
      .map(
        (k) =>
          this.translateService.instant(
            GROUP_LEVELS.find((l) => l.key === k)!.labelKey
          ) as string
      )
      .join(' › ');
  }

  toggleMenu(ev: MouseEvent): void {
    ev.stopPropagation();
    this.menuOpen = !this.menuOpen;
  }

  isChecked(k: GroupLevel): boolean {
    return this.groupSel.includes(k);
  }

  toggleLevel(k: GroupLevel, ev: MouseEvent): void {
    ev.stopPropagation(); // menu stays open (legacy in-place sync)
    const i = this.groupSel.indexOf(k);
    if (i >= 0) this.groupSel.splice(i, 1);
    else this.groupSel.push(k);
    this.closed.clear(); // legacy _tblInit=false → everything re-opens
    this.render();
  }

  clearLevels(ev: MouseEvent): void {
    ev.stopPropagation();
    this.groupSel = [];
    this.closed.clear();
    this.render();
  }

  @HostListener('document:click', ['$event'])
  onDocClick(ev: MouseEvent): void {
    if (!this.menuOpen) return;
    const t = ev.target as HTMLElement;
    if (t && t.closest && t.closest('.cam-group-dd')) return;
    this.menuOpen = false;
  }

  /* ── rows ── */

  toggleGroup(key: string): void {
    if (this.closed.has(key)) this.closed.delete(key);
    else this.closed.add(key);
    this.render();
  }

  streamKey(r: CamRow): string {
    return r.streamKind === 'youtube'
      ? 'CAMERAS_TABLE.STREAM_YOUTUBE'
      : r.streamKind === 'rtsp'
      ? 'CAMERAS_TABLE.STREAM_RTSP'
      : 'CAMERAS_TABLE.STREAM_NONE';
  }

  /** Edit stays a disabled hint: the wizard route exposes no edit entry (no
      route params / query params / inputs — editingCid is internal to its
      road flow). Delete goes through the store's existing removal API. */
  deleteCam(r: CamRow, ev: MouseEvent): void {
    ev.stopPropagation();
    const msg = this.translateService.instant('CAMERAS_TABLE.CONFIRM_DELETE', {
      name: r.name,
    }) as string;
    if (!confirm(msg)) return;
    this.store.deleteCamera(r.cam.id); // changed$ bump re-renders the table
  }

  trackEntry(i: number, e: RenderEntry): string {
    return e.kind === 'group'
      ? 'g:' + e.key
      : 'c:' + (e.row?.cam.uid || e.row?.cam.id || i);
  }
}
