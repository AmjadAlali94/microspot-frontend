// libs/micropolis/src/lib/modules/dashboard/services/dash-data.service.ts
// The legacy dashboard's data universe (legacy dashboard.js): the per-area
// raw maps (window._BUILDINGS_BY_AREA / _ROADS_BY_AREA / _OUTDOOR_BY_AREA),
// live counts, area labels, and the v739 edits model — table edits are
// SESSION-MEMORY ONLY (never persisted); permanence is the export/ZIP flow.
// Data ships as the same shapes in /geo/*.json (built from shared-assets).
import { Injectable, computed, signal } from '@angular/core';
import { BuildingModelDoc } from '../core/dash-backdrop.controller';
import {
  fetchBuildingModel,
  saveBuildingModel,
  uploadBuildingModel,
} from '../../shared-module/services/building-model.api';

/** [gId, maxH|null, partCount, lng, lat, name?, category?, landmark?,
 *   floors?, nameAr?, osmId?] — maxH null = no source knows it; osmId is the
 *   source feature id the map reports for this building. */
export type BldTuple = [
  number,
  number | null,
  number,
  number,
  number,
  string?,
  string?,
  (boolean | number)?,
  (number | null)?,
  (string | null)?,
  (number | null)?
];
/** [rId, name, hwIdx, lng, lat] */
export type RoadTuple = [number, string, number, number, number];
/** [oId, name, catIdx, lng, lat] */
export type OutdoorTuple = [number, string, number, number, number];

export interface RoadMetaRec {
  ref?: string;
  oneway?: string;
  maxspeed?: string;
  length_m?: number;
  width_m?: number;
  bridge?: string;
  tunnel?: string;
  sector?: number | string;
}

export type DashKind = 'buildings' | 'roads' | 'outdoor';

/** Unified row record (legacy iterAllBuildings/iterAllRoads/iterAllOutdoor). */
export interface DashRecord {
  id: number;
  areaCode: string;
  name: string;
  /** buildings: Arabic display name (DB column, Amjad 2026-07-16) */
  nameAr?: string;
  lng: number;
  lat: number;
  _src: 'original' | 'modified' | 'added';
  // buildings
  /** null = no source publishes this building's height (~88% of Dubai) */
  maxH?: number | null;
  parts?: number;
  category?: string;
  landmark?: boolean;
  /** the SOURCE feature id — the same id the map reports for the building
   *  under the cursor, so a click resolves to this row BY ID */
  osmId?: number | null;
  /** DB mode: explicit floor count (null = derive from maxH, or unknown) */
  floors?: number | null;
  // roads
  hwIdx?: number;
  meta?: RoadMetaRec;
  // outdoor
  catIdx?: number;
  /** DB mode: the database key for mutations (outdoor uses a surrogate PK
   *  while id shows the legacy oId). */
  dbId?: number;
}

/** Legacy window._allEdits.<kind> shape — kept verbatim for the Export JSON. */
interface EditSet {
  modified: Record<string, Record<string, unknown>>;
  deleted: string[];
  added: DashRecord[];
  addedIds: Set<string>;
}
const mkEdits = (): EditSet => ({
  modified: {},
  deleted: [],
  added: [],
  addedIds: new Set(),
});

/** legacy HW_LABELS_EN (dashboard.js 620) — road type names, verbatim. */
export const HW_LABELS_EN = [
  'motorway',
  'motorway link',
  'trunk',
  'trunk link',
  'primary',
  'primary link',
  'secondary',
  'secondary link',
  'tertiary',
  'tertiary link',
  'residential',
  'unclassified',
  'living street',
  'service',
];

/** legacy per-gId floors override store (shared with the 3D viewer). */
const FLOORS_KEY = 'microspot_bld_floors';

@Injectable({ providedIn: 'root' })
export class DashDataService {
  // raw per-area maps — mutated in memory exactly like the legacy globals
  private buildings: Record<string, BldTuple[]> | null = null;
  private roads: Record<string, RoadTuple[]> | null = null;
  private outdoor: Record<string, OutdoorTuple[]> | null = null;
  roadsMeta: Record<string, RoadMetaRec> | null = null;
  private areaNames: Record<string, string> = {};

  /** bumps when a dataset arrives or an edit mutates it — counts/tables re-read */
  readonly tick = signal(0);

  /** Phase 2 (Amjad 2026-07-14): true when /api/v1/geo answers — counts,
   *  pages and edits then go to the DATABASE (persistent); false keeps the
   *  static-file read-only fallback. */
  readonly dbMode = signal(false);
  private dbCounts: {
    buildings: number;
    roads: number;
    outdoor: Record<string, number>;
    edits: number;
  } | null = null;

  private edits: Record<DashKind, EditSet> = {
    buildings: mkEdits(),
    roads: mkEdits(),
    outdoor: mkEdits(),
  };

  /** topbar chip — DB mode counts persistent edits (src != original). */
  readonly editsCount = computed(() => {
    this.tick();
    if (this.dbMode() && this.dbCounts) return this.dbCounts.edits;
    let n = 0;
    for (const k of Object.keys(this.edits) as DashKind[]) {
      const e = this.edits[k];
      n += Object.keys(e.modified).length + e.deleted.length + e.added.length;
    }
    return n;
  });

  private coreStarted = false;
  private roadsMetaP: Promise<void> | null = null;

  /** Kick every dataset the sidebar counts need (legacy loads all at boot).
   *  Each arrival bumps the tick so counts fill in as they land. */
  loadCore(): void {
    if (this.coreStarted) return;
    this.coreStarted = true;
    void fetch('/geo/area-names.json')
      .then((r) => r.json())
      .then((j: Record<string, string>) => {
        this.areaNames = j || {};
        this.tick.update((t) => t + 1);
      })
      .catch(() => undefined);
    // phase 2: DB first — counts from the API, plus the buildings index
    // (Place columns / camera enrichment); tables page server-side.
    void fetch('/api/v1/geo/counts')
      .then((r) =>
        r.ok ? r.json() : Promise.reject(new Error('geo api down'))
      )
      .then((j: typeof this.dbCounts) => {
        this.dbCounts = j;
        this.dbMode.set(true);
        this.tick.update((t) => t + 1);
        return fetch('/api/v1/geo/buildings-dataset');
      })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: Record<string, BldTuple[]> | null) => {
        if (j) {
          this.buildings = j;
          this.bldIdx = null;
          this.osmIdx = null;
          this.tick.update((t) => t + 1);
        }
      })
      .catch(() => this.loadStaticTables());
  }

  /** offline fallback: the read-only static datasets (pre-phase-2 mode). */
  private loadStaticTables(): void {
    void fetch('/geo/buildings-by-area.json')
      .then((r) => r.json())
      .then((j: Record<string, BldTuple[]>) => {
        this.buildings = j || {};
        this.osmIdx = null;
        this.tick.update((t) => t + 1);
      })
      .catch(() => undefined);
    void fetch('/geo/roads-by-area.json')
      .then((r) => r.json())
      .then((j: Record<string, RoadTuple[]>) => {
        this.roads = j || {};
        this.tick.update((t) => t + 1);
      })
      .catch(() => undefined);
    void fetch('/geo/outdoor-by-area.json')
      .then((r) => r.json())
      .then((j: Record<string, OutdoorTuple[]>) => {
        this.outdoor = j || {};
        this.tick.update((t) => t + 1);
      })
      .catch(() => undefined);
  }

  /** osmId → record. Built once per dataset load; the map reports the source
   *  id of the building under the cursor and this lands on ITS row, exactly —
   *  no radius, no nearest-centroid tie-break (Amjad 2026-07-17). */
  private osmIdx: Map<string, { record: BldTuple; areaCode: string }> | null =
    null;

  findBuildingByOsmId(
    osmId: string | number
  ): { record: BldTuple; areaCode: string } | null {
    if (!this.buildings) return null;
    if (!this.osmIdx) {
      this.osmIdx = new Map();
      for (const aCode of Object.keys(this.buildings)) {
        for (const b of this.buildings[aCode]) {
          const oid = b[10];
          if (oid != null)
            this.osmIdx.set(String(oid), { record: b, areaCode: aCode });
        }
      }
    }
    return this.osmIdx.get(String(osmId)) ?? null;
  }

  /** legacy findBuildingNearLngLat (map-main.js, verbatim): nearest
   *  building record to a map click within a small degree radius. Kept as the
   *  fallback for features the tiles give no id for. */
  findBuildingNear(
    lng: number,
    lat: number,
    radiusDeg = 0.005
  ): { record: BldTuple; areaCode: string } | null {
    if (!this.buildings) return null;
    const r = radiusDeg;
    const minLng = lng - r,
      maxLng = lng + r,
      minLat = lat - r,
      maxLat = lat + r;
    let best: BldTuple | null = null;
    let bestDist = Infinity;
    let bestArea: string | null = null;
    for (const aCode of Object.keys(this.buildings)) {
      const arr = this.buildings[aCode];
      for (const b of arr) {
        if (b[3] < minLng || b[3] > maxLng || b[4] < minLat || b[4] > maxLat)
          continue;
        const dx = b[3] - lng,
          dy = b[4] - lat;
        const d = dx * dx + dy * dy;
        if (d < bestDist) {
          bestDist = d;
          best = b;
          bestArea = aCode;
        }
      }
    }
    return best ? { record: best, areaCode: bestArea as string } : null;
  }

  /** zero-based rank of a building inside the CURRENT filters (g_id order)
   *  — powers the map-click → table-page jump. -1 = filtered out. */
  async fetchBuildingRank(
    gId: string,
    f: Parameters<DashDataService['fetchGeoPage']>[2]
  ): Promise<number> {
    const p = new URLSearchParams({
      gId,
      q: f.q,
      area: f.area,
      hasName: String(f.hasName),
      landmark: String(f.landmark),
      modifiedOnly: String(f.modifiedOnly),
    });
    if (f.minH !== '') p.set('minH', f.minH);
    if (f.maxH !== '') p.set('maxH', f.maxH);
    for (const k of [
      'areas',
      'idQ',
      'nameQ',
      'nameArQ',
      'catQ',
      'src',
      'minFl',
      'maxFl',
      'minP',
      'maxP',
    ] as const) {
      const v = (f[k] || '').trim();
      if (v !== '') p.set(k, v);
    }
    try {
      const r = await fetch('/api/v1/geo/buildings/rank?' + p.toString());
      if (!r.ok) return -1;
      const j = (await r.json()) as { index: number };
      return typeof j.index === 'number' ? j.index : -1;
    } catch {
      return -1;
    }
  }

  /** distinct category values — the buildings Category filter list. */
  async fetchBuildingCategories(): Promise<string[]> {
    try {
      const r = await fetch('/api/v1/geo/buildings/categories');
      if (!r.ok) return [];
      return (await r.json()) as string[];
    } catch {
      return [];
    }
  }

  /** one building's stored 3D model — delegates to the SHARED api (one
   *  implementation for both apps — Amjad: "wire it from the database", 2026-07-16). */
  async fetchBuildingModel(
    gId: string | number
  ): Promise<(BuildingModelDoc & { source: string }) | null> {
    return fetchBuildingModel(gId);
  }

  /** upsert a building's auto-generated model — shared api delegate. */
  async saveBuildingModel(
    gId: string | number,
    model: BuildingModelDoc
  ): Promise<void> {
    return saveBuildingModel(gId, model);
  }

  /** persist a user-DESIGNED model (source=upload) — shared api delegate;
   *  throws on failure so the modal can report it (Amjad 2026-07-17). */
  async uploadBuildingModel(
    gId: string | number,
    model: BuildingModelDoc
  ): Promise<void> {
    return uploadBuildingModel(gId, model);
  }

  /** re-pull DB counts after a mutation (edits chip + sidebar). */
  refreshDbCounts(): void {
    void fetch('/api/v1/geo/counts')
      .then((r) => (r.ok ? r.json() : null))
      .then((j: typeof this.dbCounts) => {
        if (j) {
          this.dbCounts = j;
          this.tick.update((t) => t + 1);
        }
      })
      .catch(() => undefined);
  }

  // ── DB mode: server-side pages + persistent mutations ─────────────────────
  async fetchGeoPage(
    kind: DashKind,
    catIdx: number | null,
    f: {
      page: number;
      size: number;
      q: string;
      area: string;
      minH: string;
      maxH: string;
      hwType: string;
      hasName: boolean;
      landmark: boolean;
      modifiedOnly: boolean;
      // per-column filters (Amjad 2026-07-16, generalised) — optional
      /** csv of area codes (the sector→community tree multi-select) */
      areas?: string;
      idQ?: string;
      nameQ?: string;
      nameArQ?: string;
      catQ?: string;
      src?: string;
      minFl?: string;
      maxFl?: string;
      minP?: string;
      maxP?: string;
      // roads
      refQ?: string;
      maxspeedQ?: string;
      /** yes/no columns: '' all, 'T' yes, 'F' no */
      oneway?: string;
      bridge?: string;
      tunnel?: string;
      sectorQ?: string;
      minLen?: string;
      maxLen?: string;
      minW?: string;
      maxW?: string;
    }
  ): Promise<{
    rows: DashRecord[];
    totalElements: number;
    totalPages: number;
  }> {
    const { base, p } = this.geoSearchParams(kind, catIdx, f, true);
    const r = await fetch(base + '?' + p.toString());
    if (!r.ok) throw new Error('geo page unavailable');
    const j = (await r.json()) as {
      content: Record<string, unknown>[];
      totalElements: number;
      totalPages: number;
    };
    return {
      rows: j.content.map((e) => this.entityToRecord(kind, e)),
      totalElements: j.totalElements,
      totalPages: Math.max(1, j.totalPages),
    };
  }

  /** ALL matching ids in row order — the roads/outdoor map overlay draws
   *  the whole filtered set (legacy behaviour, Amjad 2026-07-16). */
  async fetchOverlayIds(
    kind: DashKind,
    catIdx: number | null,
    f: Parameters<DashDataService['fetchGeoPage']>[2]
  ): Promise<string[]> {
    if (kind !== 'roads' && kind !== 'outdoor') return [];
    try {
      const { base, p } = this.geoSearchParams(kind, catIdx, f, false);
      const r = await fetch(base + '/ids?' + p.toString());
      if (!r.ok) return [];
      return ((await r.json()) as (number | string)[]).map(String);
    } catch {
      return [];
    }
  }

  /** shared query assembly for the paged search and the ids endpoints. */
  private geoSearchParams(
    kind: DashKind,
    catIdx: number | null,
    f: Parameters<DashDataService['fetchGeoPage']>[2],
    withPaging: boolean
  ): { base: string; p: URLSearchParams } {
    const p = new URLSearchParams({
      q: f.q,
      area: f.area,
      hasName: String(f.hasName),
      modifiedOnly: String(f.modifiedOnly),
    });
    if (withPaging) {
      p.set('page', String(f.page));
      p.set('size', String(f.size));
    }
    let url = '/api/v1/geo/';
    // per-column filters — only the current kind's keys, only when set
    const colKeys: readonly (
      | 'areas'
      | 'idQ'
      | 'nameQ'
      | 'nameArQ'
      | 'catQ'
      | 'src'
      | 'minFl'
      | 'maxFl'
      | 'minP'
      | 'maxP'
      | 'refQ'
      | 'maxspeedQ'
      | 'oneway'
      | 'bridge'
      | 'tunnel'
      | 'sectorQ'
      | 'minLen'
      | 'maxLen'
      | 'minW'
      | 'maxW'
    )[] =
      kind === 'buildings'
        ? [
            'areas',
            'idQ',
            'nameQ',
            'nameArQ',
            'catQ',
            'src',
            'minFl',
            'maxFl',
            'minP',
            'maxP',
          ]
        : kind === 'roads'
        ? [
            'areas',
            'idQ',
            'nameQ',
            'src',
            'refQ',
            'maxspeedQ',
            'oneway',
            'bridge',
            'tunnel',
            'sectorQ',
            'minLen',
            'maxLen',
            'minW',
            'maxW',
          ]
        : ['areas', 'idQ', 'nameQ', 'src'];
    for (const k of colKeys) {
      const v = (f[k] || '').trim();
      if (v !== '') p.set(k, v);
    }
    if (kind === 'buildings') {
      url += 'buildings';
      if (f.minH !== '') p.set('minH', f.minH);
      if (f.maxH !== '') p.set('maxH', f.maxH);
      p.set('landmark', String(f.landmark));
    } else if (kind === 'roads') {
      url += 'roads';
      if (f.hwType !== '') p.set('hwIdx', f.hwType);
    } else {
      url += 'outdoor';
      p.set('catIdx', String(catIdx ?? 0));
    }
    return { base: url, p };
  }

  private entityToRecord(
    kind: DashKind,
    e: Record<string, unknown>
  ): DashRecord {
    const num = (v: unknown): number => (typeof v === 'number' ? v : 0);
    if (kind === 'buildings') {
      return {
        id: num(e['gId']),
        dbId: num(e['gId']),
        areaCode: String(e['areaCode'] ?? ''),
        name: (e['name'] as string) || '',
        nameAr: (e['nameAr'] as string) || '',
        category: (e['category'] as string) || '',
        landmark: !!e['landmark'],
        // height stays NULL when no source knows it — num() would turn that
        // into a confident 0.0 m (Amjad 2026-07-17)
        maxH: typeof e['maxH'] === 'number' ? (e['maxH'] as number) : null,
        parts: num(e['parts']) || 1,
        lng: num(e['lng']),
        lat: num(e['lat']),
        floors: (e['floors'] as number | null) ?? null,
        osmId: (e['osmId'] as number | null) ?? null,
        _src: (e['src'] as DashRecord['_src']) || 'original',
      };
    }
    if (kind === 'roads') {
      return {
        id: num(e['rId']),
        dbId: num(e['rId']),
        areaCode: String(e['areaCode'] ?? ''),
        name: (e['name'] as string) || '',
        hwIdx: e['hwIdx'] as number | undefined,
        lng: num(e['lng']),
        lat: num(e['lat']),
        meta: {
          ref: e['ref'] as string | undefined,
          oneway: e['oneway'] as string | undefined,
          maxspeed: e['maxspeed'] as string | undefined,
          length_m: e['lengthM'] as number | undefined,
          width_m: e['widthM'] as number | undefined,
          bridge: e['bridge'] as string | undefined,
          tunnel: e['tunnel'] as string | undefined,
          sector: e['sector'] as string | undefined,
        },
        _src: (e['src'] as DashRecord['_src']) || 'original',
      };
    }
    return {
      id: num(e['oId']),
      dbId: num(e['id']),
      areaCode: String(e['areaCode'] ?? ''),
      name: (e['name'] as string) || '',
      catIdx: e['catIdx'] as number | undefined,
      lng: num(e['lng']),
      lat: num(e['lat']),
      _src: (e['src'] as DashRecord['_src']) || 'original',
    };
  }

  async dbDelete(kind: DashKind, rec: DashRecord): Promise<boolean> {
    const seg =
      kind === 'buildings'
        ? 'buildings'
        : kind === 'roads'
        ? 'roads'
        : 'outdoor';
    try {
      const r = await fetch('/api/v1/geo/' + seg + '/' + (rec.dbId ?? rec.id), {
        method: 'DELETE',
      });
      if (r.ok) this.refreshDbCounts();
      return r.ok;
    } catch {
      return false;
    }
  }

  async dbAddBuilding(rec: DashRecord): Promise<boolean> {
    try {
      const r = await fetch('/api/v1/geo/buildings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gId: rec.id || null,
          areaCode: rec.areaCode,
          maxH: rec.maxH ?? 0,
          parts: rec.parts ?? 1,
          lng: rec.lng,
          lat: rec.lat,
          name: rec.name || '',
          nameAr: rec.nameAr || '',
          category: rec.category || '',
          landmark: !!rec.landmark,
          floors: rec.floors ?? null,
        }),
      });
      if (r.ok) this.refreshDbCounts();
      return r.ok;
    } catch {
      return false;
    }
  }

  async dbPatchBuilding(
    rec: DashRecord,
    patch: Partial<DashRecord>
  ): Promise<boolean> {
    try {
      const r = await fetch('/api/v1/geo/buildings/' + (rec.dbId ?? rec.id), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          maxH: patch.maxH ?? rec.maxH ?? 0,
          parts: patch.parts ?? rec.parts ?? 1,
          name: patch.name ?? rec.name ?? '',
          nameAr: patch.nameAr ?? rec.nameAr ?? '',
          category: patch.category ?? rec.category ?? '',
          landmark: patch.landmark ?? !!rec.landmark,
          floors:
            patch.floors !== undefined ? patch.floors : rec.floors ?? null,
        }),
      });
      if (r.ok) this.refreshDbCounts();
      return r.ok;
    } catch {
      return false;
    }
  }

  /** DB-wide factory reset (legacy resetAllEdits, now server-side). */
  async dbReset(): Promise<boolean> {
    try {
      const r = await fetch('/api/v1/geo/reset', { method: 'POST' });
      if (r.ok) {
        this.dbCounts = (await r.json()) as typeof this.dbCounts;
        this.tick.update((t) => t + 1);
      }
      return r.ok;
    } catch {
      return false;
    }
  }

  /** roads-meta is 26 MB — fetched only when the Roads category opens. */
  loadRoadsMeta(): Promise<void> {
    if (this.roadsMeta) return Promise.resolve();
    if (!this.roadsMetaP) {
      this.roadsMetaP = fetch('/geo/roads-meta.json')
        .then((r) => r.json())
        .then((j: Record<string, RoadMetaRec>) => {
          this.roadsMeta = j || {};
          this.tick.update((t) => t + 1);
        })
        .catch(() => undefined) as Promise<void>;
    }
    return this.roadsMetaP;
  }

  // ── counts (DB mode: the API; fallback: sums over the static maps) ─────────
  countBuildings(): number | null {
    if (this.dbMode() && this.dbCounts) return this.dbCounts.buildings;
    if (!this.buildings) return null;
    return Object.values(this.buildings).reduce((a, b) => a + b.length, 0);
  }
  countRoads(): number | null {
    if (this.dbMode() && this.dbCounts) return this.dbCounts.roads;
    if (!this.roads) return null;
    return Object.values(this.roads).reduce((a, b) => a + b.length, 0);
  }
  countOutdoor(catIdx: number): number | null {
    if (this.dbMode() && this.dbCounts)
      return this.dbCounts.outdoor[String(catIdx)] ?? 0;
    if (!this.outdoor) return null;
    let n = 0;
    for (const rows of Object.values(this.outdoor))
      for (const r of rows) if (r[2] === catIdx) n++;
    return n;
  }

  // ── area helpers (legacy getAreaLabel/getAreasSorted) ──────────────────────
  areaLabel(code: string | number): string {
    return this.areaNames[String(code)] || '#' + code;
  }
  areasSorted(): { c: string; n: string }[] {
    return Object.entries(this.areaNames)
      .map(([c, n]) => ({ c, n }))
      .sort((a, b) => a.n.localeCompare(b.n));
  }

  // ── records (legacy iterAll* generators) ───────────────────────────────────
  records(kind: DashKind, catIdx?: number): DashRecord[] {
    const out: DashRecord[] = [];
    const e = this.edits[kind];
    if (kind === 'buildings' && this.buildings) {
      for (const [areaCode, rows] of Object.entries(this.buildings)) {
        for (const r of rows) {
          out.push({
            id: r[0],
            areaCode,
            maxH: r[1],
            parts: r[2],
            lng: r[3],
            lat: r[4],
            name: r[5] || '',
            category: r[6] || '',
            landmark: !!r[7],
            _src: this.srcOf(e, r[0]),
          });
        }
      }
    } else if (kind === 'roads' && this.roads) {
      const meta = this.roadsMeta || {};
      for (const [areaCode, rows] of Object.entries(this.roads)) {
        for (const r of rows) {
          out.push({
            id: r[0],
            areaCode,
            name: r[1] || '',
            hwIdx: r[2],
            lng: r[3],
            lat: r[4],
            meta: meta[String(r[0])],
            _src: this.srcOf(e, r[0]),
          });
        }
      }
    } else if (kind === 'outdoor' && this.outdoor) {
      for (const [areaCode, rows] of Object.entries(this.outdoor)) {
        for (const r of rows) {
          if (catIdx != null && r[2] !== catIdx) continue;
          out.push({
            id: r[0],
            areaCode,
            name: r[1] || '',
            catIdx: r[2],
            lng: r[3],
            lat: r[4],
            _src: this.srcOf(e, r[0]),
          });
        }
      }
    }
    return out;
  }

  private srcOf(e: EditSet, id: number): DashRecord['_src'] {
    const k = String(id);
    if (e.addedIds.has(k)) return 'added';
    return e.modified[k] ? 'modified' : 'original';
  }

  /** building index for the cameras table (gId → name/coords/area). */
  private bldIdx: Map<
    string,
    { name: string; lng: number; lat: number; areaCode: string }
  > | null = null;
  buildingByGId(
    gId: string | number
  ): { name: string; lng: number; lat: number; areaCode: string } | undefined {
    if (!this.bldIdx) {
      if (!this.buildings) return undefined;
      this.bldIdx = new Map();
      for (const [areaCode, rows] of Object.entries(this.buildings))
        for (const r of rows)
          this.bldIdx.set(String(r[0]), {
            name: r[5] || '',
            lng: r[3],
            lat: r[4],
            areaCode,
          });
    }
    return this.bldIdx.get(String(gId));
  }

  // ── edits (legacy deleteRecord / saveRecordFromModal semantics) ────────────
  deleteRecord(kind: DashKind, rec: DashRecord): void {
    const e = this.edits[kind];
    const k = String(rec.id);
    if (rec._src === 'added') {
      e.added = e.added.filter((r) => String(r.id) !== k);
      e.addedIds.delete(k);
    } else {
      delete e.modified[k];
      e.deleted.push(k);
    }
    this.removeInMemory(kind, rec);
    this.tick.update((t) => t + 1);
  }

  addBuilding(rec: DashRecord): void {
    const e = this.edits.buildings;
    e.added.push(rec);
    e.addedIds.add(String(rec.id));
    if (!this.buildings) this.buildings = {};
    const rows =
      this.buildings[rec.areaCode] || (this.buildings[rec.areaCode] = []);
    rows.push([
      rec.id,
      rec.maxH || 0,
      rec.parts || 1,
      rec.lng,
      rec.lat,
      rec.name || '',
      rec.category || '',
      rec.landmark ? 1 : 0,
    ]);
    this.bldIdx = null;
    this.tick.update((t) => t + 1);
  }

  patchBuilding(rec: DashRecord, patch: Partial<DashRecord>): void {
    const e = this.edits.buildings;
    const k = String(rec.id);
    if (rec._src === 'added') {
      const added = e.added.find((r) => String(r.id) === k);
      if (added) Object.assign(added, patch);
    } else {
      e.modified[k] = {
        ...(e.modified[k] || {}),
        ...(patch as Record<string, unknown>),
      };
    }
    // patch the raw tuple (legacy patchBuildingInMemory: b[1],b[2],b[5],b[6],b[7])
    const rows = this.buildings?.[rec.areaCode] || [];
    const t = rows.find((r) => String(r[0]) === k);
    if (t) {
      if (patch.maxH != null) t[1] = patch.maxH;
      if (patch.parts != null) t[2] = patch.parts;
      if (patch.name != null) t[5] = patch.name;
      if (patch.category != null) t[6] = patch.category;
      if (patch.landmark != null) t[7] = patch.landmark ? 1 : 0;
    }
    this.bldIdx = null;
    this.tick.update((tk) => tk + 1);
  }

  private removeInMemory(kind: DashKind, rec: DashRecord): void {
    const map =
      kind === 'buildings'
        ? this.buildings
        : kind === 'roads'
        ? this.roads
        : this.outdoor;
    if (!map) return;
    const rows = map[rec.areaCode];
    if (!rows) return;
    const i = rows.findIndex((r) => String(r[0]) === String(rec.id));
    if (i >= 0) rows.splice(i, 1);
    if (kind === 'buildings') this.bldIdx = null;
  }

  /** legacy resetAllEdits: clear edits and reload the pristine datasets. */
  resetAllEdits(): void {
    this.edits = { buildings: mkEdits(), roads: mkEdits(), outdoor: mkEdits() };
    this.buildings = null;
    this.roads = null;
    this.outdoor = null;
    this.roadsMeta = null;
    this.roadsMetaP = null;
    this.bldIdx = null;
    this.coreStarted = false;
    this.loadCore();
  }

  /** legacy exportEdits(kind): the edits JSON, verbatim shape. */
  exportEditsJson(kind: DashKind): string {
    const e = this.edits[kind];
    return JSON.stringify(
      { modified: e.modified, deleted: e.deleted, added: e.added },
      null,
      2
    );
  }

  /** current (edits-baked) dataset JSON — the ZIP/save flows. */
  bakeDatasetJson(kind: DashKind): string {
    const map =
      kind === 'buildings'
        ? this.buildings
        : kind === 'roads'
        ? this.roads
        : this.outdoor;
    return JSON.stringify(map || {});
  }

  // ── floors override store (legacy microspot_bld_floors) ────────────────────
  floorsFor(gId: number, maxH: number | undefined | null): number | null {
    try {
      const j = JSON.parse(localStorage.getItem(FLOORS_KEY) || '{}');
      const v = j[String(gId)];
      if (typeof v === 'number' && v >= 1) return v;
    } catch {
      /* corrupt store — fall through to the auto rule */
    }
    // no height anywhere → no floor count. 30 m was a stand-in that
    // printed a confident number for a building nobody measured.
    return maxH != null ? Math.max(1, Math.round(maxH / 4.0)) : null;
  }

  setFloorsFor(gId: number, floors: number | null): void {
    try {
      const j = JSON.parse(localStorage.getItem(FLOORS_KEY) || '{}');
      if (floors == null) delete j[String(gId)];
      else j[String(gId)] = floors;
      localStorage.setItem(FLOORS_KEY, JSON.stringify(j));
    } catch {
      /* storage unavailable — the auto fallback still applies */
    }
  }
}
