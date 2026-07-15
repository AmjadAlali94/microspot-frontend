// libs/micropolis/src/lib/modules/map/services/drawer-tree.service.ts
// Cameras-drawer tree engine — faithful port of map-main.js _ctCams (store
// flatten), _CT_LEVEL_DEFS + _ctLevelNodes (grouped recursive build with the
// dashboard levelKL skip rule + sort contract: camera rows first → floors/
// sectors numeric → folders by name) and _ctRenderSearch (source-grouped
// results). Sub-run 4: the dummy fleet merges in flatten() (FleetService).
import { Injectable, Injector } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { CameraStoreService } from '../../shared-module/services/camera-store.service';
import { GeoDatasetsService } from '../../shared-module/services/geo-datasets.service';
import { BuildingLite } from '../../shared-module/models/geo.model';
import { GeoIndexService } from './geo-index.service';
import { FleetService, venueIcon } from './fleet.service';
import {
  GroupLevel,
  SearchRow,
  SearchSection,
  TreeCamRecord,
  TreeNode,
  TreeRowAction,
} from '../core/models/map-tree.model';

const TYPE_NAME: Record<string, string> = {
  in: 'Indoor',
  st: 'Street',
  out: 'Outdoor',
};
const TYPE_ICON: Record<string, string> = {
  in: 'ti-building',
  st: 'ti-road',
  out: 'ti-trees',
};

interface LevelDef {
  key(c: TreeCamRecord): string | null;
  name(c: TreeCamRecord): string;
  icon(c: TreeCamRecord): string; // 'folder' | tabler icon name
  action(c: TreeCamRecord): TreeRowAction | null;
}

export function floorName(fl: number | undefined): string {
  return fl === 1 ? 'Ground' : 'Floor ' + ((fl || 1) - 1);
}

@Injectable({ providedIn: 'root' })
export class DrawerTreeService {
  private cameraStore: CameraStoreService;
  private geoDatasets: GeoDatasetsService;
  private geoIndex: GeoIndexService;
  private fleet: FleetService;
  private translate: TranslateService;
  private bidx: Record<string, BuildingLite> | null = null;

  constructor(injector: Injector) {
    this.cameraStore = injector.get(CameraStoreService);
    this.geoDatasets = injector.get(GeoDatasetsService);
    this.geoIndex = injector.get(GeoIndexService);
    this.fleet = injector.get(FleetService);
    this.translate = injector.get(TranslateService);
  }

  /** Preload the datasets the tree needs (buildings index + communities). */
  async prepare(): Promise<void> {
    const buildings = await this.geoDatasets.loadBuildings();
    await this.geoIndex.load();
    const bidx: Record<string, BuildingLite> = {};
    for (const b of buildings) bidx[String(b.gId)] = b;
    this.bidx = bidx;
    // the dummy fleet is optional — a failed fetch resolves empty
    await this.fleet.load();
  }

  /** Flatten the LIVE store into tree records (legacy _ctCams, real cams only). */
  flatten(): TreeCamRecord[] {
    const out: TreeCamRecord[] = [];
    const bidx = this.bidx || {};
    for (const c of this.cameraStore.list()) {
      if (!c) continue;
      if (
        String(c.kind || '')
          .toLowerCase()
          .includes('road')
      ) {
        const rId = String(c.rId != null ? c.rId : 'r-' + c.id);
        // legacy falls back to the roads index for missing areaCode/roadName
        // (its index was boot-loaded; ours only when already fetched — lazy).
        const idxLoaded = Object.keys(this.geoDatasets.roadsIndex).length > 0;
        const ac =
          String(c.areaCode || '') ||
          (idxLoaded ? this.geoDatasets.roadAreaCode(rId) : '');
        const rec: TreeCamRecord = {
          id: c.id,
          type: 'st',
          name: c.name || 'Camera',
          areaCode: ac,
          areaName: this.geoIndex.areaName(ac),
          rId,
          roadName:
            c.roadName ||
            (idxLoaded ? this.geoDatasets.roadName(rId) : '') ||
            'Road',
          lng: c.lng,
          lat: c.lat,
        };
        rec.q = this.haystack(rec);
        out.push(rec);
      } else if (c.gId != null) {
        const meta = bidx[String(c.gId)];
        const ac = meta ? String(meta.areaCode) : '';
        const rec: TreeCamRecord = {
          id: c.id,
          type: 'in',
          name: c.name || 'Camera',
          areaCode: ac,
          areaName: this.geoIndex.areaName(ac),
          gId: String(c.gId),
          bName: (meta && meta.name) || 'Building ' + c.gId,
          bLng: meta ? meta.lng : null,
          bLat: meta ? meta.lat : null,
          floor: c.floor || 1,
        };
        rec.q = this.haystack(rec);
        out.push(rec);
      }
    }
    // legacy _ctCams 6192: the fleet joins the SAME flat list — group-by,
    // search, counters and bigFleet all see one dataset
    const dm = this.fleet.records;
    return dm.length ? out.concat(dm) : out;
  }

  private haystack(c: TreeCamRecord): string {
    return (
      c.name +
      ' ' +
      (c.bName || '') +
      ' ' +
      (c.roadName || '') +
      ' ' +
      c.areaName
    ).toLowerCase();
  }

  private levelDefs(): Record<GroupLevel, LevelDef> {
    const gi = this.geoIndex;
    return {
      sector: {
        key: (c) => 'S' + gi.path(c.areaCode).sectorId,
        name: (c) => gi.path(c.areaCode).sectorName,
        icon: () => 'folder',
        action: (c) => {
          const s = gi.path(c.areaCode).sectorId;
          return /^\d+$/.test(s) ? { kind: 'sector', sectorId: s } : null;
        },
      },
      district: {
        // only a REAL group (2+ communities sharing a base) earns a folder
        key: (c) => {
          const p = gi.path(c.areaCode);
          return p.groupBase ? 'D' + p.sectorId + '|' + p.groupBase : null;
        },
        name: (c) => gi.path(c.areaCode).groupBase || '',
        icon: () => 'folder',
        action: (c) => {
          const p = gi.path(c.areaCode);
          return p.groupBase
            ? { kind: 'grp', sectorId: p.sectorId, base: p.groupBase }
            : null;
        },
      },
      area: {
        key: (c) => 'a' + c.areaCode,
        name: (c) => c.areaName,
        icon: () => 'folder',
        action: (c) => ({ kind: 'area', areaCode: c.areaCode }),
      },
      type: {
        key: (c) => c.type,
        name: (c) => TYPE_NAME[c.type] || c.type,
        icon: (c) => TYPE_ICON[c.type] || 'ti-category',
        action: () => null,
      },
      building: {
        // legacy 6229–6238: outdoor venues group by venue with their
        // category icon and a fly-to action
        key: (c) =>
          c.type === 'out'
            ? 'v' + c.vIdx
            : c.type === 'in'
            ? 'b' + c.gId
            : 'r' + c.rId,
        name: (c) =>
          c.type === 'out'
            ? c.venue || 'Outdoor'
            : c.type === 'in'
            ? c.bName || ''
            : c.roadName || '',
        icon: (c) =>
          c.type === 'out'
            ? venueIcon(c.cat ?? 6)
            : c.type === 'in'
            ? 'ti-building-skyscraper'
            : 'ti-route',
        action: (c) =>
          c.type === 'out'
            ? { kind: 'place', lng: c.lng || 55.27, lat: c.lat || 25.2 }
            : c.type === 'in'
            ? { kind: 'building', gId: c.gId! }
            : {
                kind: 'road',
                rId: c.rId!,
                lng: c.lng || 55.27,
                lat: c.lat || 25.2,
                areaCode: c.areaCode,
              },
      },
      floor: {
        key: (c) => (c.type === 'in' ? 'f' + c.floor : null),
        name: (c) => floorName(c.floor),
        icon: () => 'ti-stack-2',
        action: () => null,
      },
    };
  }

  /** Grouped recursive build — legacy _ctLevelNodes verbatim semantics. */
  buildNodes(
    cams: TreeCamRecord[],
    levels: GroupLevel[],
    isOpen: (key: string, depth: number) => boolean,
    li = 0,
    pathKey = '',
    depth = 0
  ): { label: string; ord: number | null; node: TreeNode }[] {
    if (li >= levels.length) {
      return cams.map((c) => ({
        label: '',
        ord: -1,
        node: this.camNode(c, depth, false),
      }));
    }
    const def = this.levelDefs()[levels[li]];
    const groups = new Map<string, TreeCamRecord[]>();
    const skip: TreeCamRecord[] = [];
    for (const c of cams) {
      const k = def.key(c);
      if (k == null) {
        skip.push(c);
        continue;
      }
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(c);
    }
    const nodes = skip.length
      ? this.buildNodes(skip, levels, isOpen, li + 1, pathKey, depth)
      : [];
    for (const [k, list] of groups.entries()) {
      const rowKey = pathKey + '/' + k;
      const open = isOpen(rowKey, depth);
      const c0 = list[0];
      const node: TreeNode = {
        kind: 'folder',
        key: rowKey,
        label: def.name(c0),
        depth,
        icon: def.icon(c0),
        count: list.length,
        open,
        action: def.action(c0),
        children: open
          ? this.buildNodes(
              list,
              levels,
              isOpen,
              li + 1,
              rowKey,
              depth + 1
            ).map((n) => n.node)
          : [],
      };
      nodes.push({
        label: def.name(c0) || '',
        ord:
          levels[li] === 'floor'
            ? list[0].floor || 0
            : levels[li] === 'sector'
            ? parseInt(k.slice(1), 10) || 99
            : null,
        node,
      });
    }
    nodes.sort((x, y) => {
      const xl = x.ord === -1 ? 0 : 1,
        yl = y.ord === -1 ? 0 : 1;
      if (xl !== yl) return xl - yl; // camera rows first
      if (x.ord != null && y.ord != null) return x.ord - y.ord; // floors/sectors numeric
      return x.label.localeCompare(y.label); // folders by name
    });
    return nodes;
  }

  private camNode(c: TreeCamRecord, depth: number, withSub: boolean): TreeNode {
    return {
      kind: 'cam',
      key: 'cam-' + c.id,
      label: c.name,
      depth,
      cam: c,
      sub: withSub
        ? c.type === 'in'
          ? (c.bName || '') + ' · ' + floorName(c.floor)
          : c.roadName || ''
        : '',
    };
  }

  /** Flatten open nodes into a render list. */
  visibleRows(nodes: TreeNode[]): TreeNode[] {
    const out: TreeNode[] = [];
    const walk = (list: TreeNode[]) => {
      for (const n of list) {
        out.push(n);
        if (n.kind === 'folder' && n.open && n.children) walk(n.children);
      }
    };
    walk(nodes);
    return out;
  }

  /** Source-grouped search sections (legacy _ctRenderSearch, sans Nominatim —
   *  the drawer merges the places section itself). */
  search(q: string): SearchSection[] {
    const sections: SearchSection[] = [];
    // areas — full communities dataset (cap 6)
    const areas: SearchRow[] = [];
    for (const f of this.geoIndex.features) {
      const n = f.properties.n || '';
      // legacy matches the English name (lowercased) OR the ARABIC name `a`
      if (
        n.toLowerCase().includes(q) ||
        String(f.properties.a || '').includes(q)
      ) {
        areas.push({
          label: n,
          icon: 'folder',
          action: { kind: 'area', areaCode: String(f.properties.c) },
        });
        if (areas.length >= 6) break;
      }
    }
    if (areas.length)
      sections.push({
        title: this.translate.instant('MAP.SEARCH_SECTION.AREAS'),
        count: areas.length,
        rows: areas,
      });

    // buildings — everything, not only camera'd ones (cap 8)
    const blds: SearchRow[] = [];
    for (const gId of Object.keys(this.bidx || {})) {
      const b = this.bidx![gId];
      if (b.name && b.name.toLowerCase().includes(q)) {
        blds.push({
          label: b.name,
          icon: 'ti-building-skyscraper',
          action: { kind: 'building', gId },
        });
        if (blds.length >= 8) break;
      }
    }
    if (blds.length)
      sections.push({
        title: this.translate.instant('MAP.SEARCH_SECTION.BUILDINGS'),
        count: blds.length,
        rows: blds,
      });

    // cameras (cap 10)
    const cams = this.flatten().filter((c) => (c.q || '').includes(q));
    if (cams.length) {
      sections.push({
        title: this.translate.instant('MAP.SEARCH_SECTION.CAMERAS'),
        count: cams.length,
        rows: cams.slice(0, 10).map((c) => ({
          label: c.name,
          icon: 'cam',
          sub:
            c.type === 'in'
              ? (c.bName || '') + ' · ' + floorName(c.floor)
              : c.roadName || '',
          action: { kind: 'cam', cam: c },
        })),
      });
    }

    // roads — from the light per-area index (cap 8; loaded lazily by the drawer)
    const roads: SearchRow[] = [];
    const byArea = this.geoDatasets.roadsIndex;
    outer: for (const ac of Object.keys(byArea)) {
      for (const r of byArea[ac]) {
        if (
          String(r[1] || '')
            .toLowerCase()
            .includes(q)
        ) {
          roads.push({
            label: r[1],
            icon: 'ti-route',
            action: {
              kind: 'road',
              rId: String(r[0]),
              lng: r[3],
              lat: r[4],
              areaCode: String(ac),
            },
          });
          if (roads.length >= 8) break outer;
        }
      }
    }
    if (roads.length)
      sections.push({
        title: this.translate.instant('MAP.SEARCH_SECTION.ROADS'),
        count: roads.length,
        rows: roads,
      });

    return sections;
  }
}
