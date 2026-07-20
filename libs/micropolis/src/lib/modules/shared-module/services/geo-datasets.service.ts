import { Injectable } from '@angular/core';
import {
  BuildingLite,
  BuildingTuple,
  RoadMeta,
  RoadTuple,
  RoadsGeom,
  HW_DEFAULT_WIDTH,
} from '../models/geo.model';

/**
 * Lazy loader for the geo datasets (D3): the legacy app document.write()s
 * data/buildings.js + data/roads.js (83 MB) at boot; here they are static
 * JSON assets under /geo/, fetched on first use and cached for the app's
 * lifetime. Shapes are byte-identical to the legacy window globals.
 */
@Injectable({ providedIn: 'root' })
export class GeoDatasetsService {
  private buildings: BuildingLite[] | null = null;
  private buildingsP: Promise<BuildingLite[]> | null = null;
  private roadsGeom: RoadsGeom | null = null;
  private roadsMeta: Record<string, RoadMeta> | null = null;
  private roadsByArea: Record<string, RoadTuple[]> | null = null;
  private roadsP: Promise<void> | null = null;
  private areaNames: Record<string, string> | null = null;
  private areaNamesP: Promise<Record<string, string>> | null = null;

  /** Community names — needed by BOTH flows (roads used to show '#code'). */
  private loadAreaNames(): Promise<Record<string, string>> {
    if (this.areaNames) return Promise.resolve(this.areaNames);
    if (!this.areaNamesP) {
      this.areaNamesP = fetch('/geo/area-names.json')
        .then((r) => r.json())
        .catch(() => ({}))
        .then((names: Record<string, string>) => {
          this.areaNames = names || {};
          return this.areaNames;
        });
    }
    return this.areaNamesP;
  }

  /** DB-FIRST (Amjad 2026-07-14): the geo datasets live in the database
   *  now (same legacy shapes served by /api/v1/geo/*); the static /geo
   *  files remain the offline fallback so the map never breaks. */
  private async fetchJson<T>(api: string, fallback: string): Promise<T> {
    try {
      const r = await fetch(api);
      if (r.ok) return (await r.json()) as T;
    } catch {
      /* backend down — static fallback below */
    }
    return fetch(fallback).then((r) => r.json() as Promise<T>);
  }

  /** All buildings flattened (legacy allBuildingsFlat — string gId, name-or-empty). */
  loadBuildings(): Promise<BuildingLite[]> {
    if (this.buildings) return Promise.resolve(this.buildings);
    if (!this.buildingsP) {
      this.buildingsP = Promise.all([
        this.fetchJson<Record<string, BuildingTuple[]>>(
          '/api/v1/geo/buildings-dataset',
          '/geo/buildings-by-area.json'
        ),
        this.loadAreaNames(),
      ]).then(
        ([byArea]: [
          Record<string, BuildingTuple[]>,
          Record<string, string>
        ]) => {
          const flat: BuildingLite[] = [];
          for (const areaCode of Object.keys(byArea)) {
            for (const b of byArea[areaCode]) {
              flat.push({
                gId: String(b[0]),
                name: b[5] || '',
                height: b[1] || 0,
                lng: b[3],
                lat: b[4],
                areaCode,
                category: b[6] || '',
              });
            }
          }
          this.buildings = flat;
          return flat;
        }
      );
    }
    return this.buildingsP;
  }

  /** Light per-area roads index ALONE (8 MB) — enough for drawer search rows;
   *  the heavy geom/meta stay lazy until a road is actually opened. */
  private roadsIdxP: Promise<void> | null = null;
  loadRoadsIndex(): Promise<void> {
    if (this.roadsByArea) return Promise.resolve();
    if (!this.roadsIdxP) {
      this.roadsIdxP = this.fetchJson<Record<string, RoadTuple[]>>(
        '/api/v1/geo/roads-index',
        '/geo/roads-by-area.json'
      )
        .then((byArea) => {
          if (!this.roadsByArea) {
            this.roadsByArea = byArea;
            this.roadNameIdx = this.roadAreaIdx = null;
          }
        })
        .catch(() => undefined);
    }
    return this.roadsIdxP;
  }

  get roadsIndex(): Record<string, RoadTuple[]> {
    return this.roadsByArea || {};
  }

  /** Roads geometry + meta + per-area index — fetched only when road mode enters. */
  loadRoads(): Promise<void> {
    if (this.roadsGeom) return Promise.resolve();
    if (!this.roadsP) {
      this.roadsP = Promise.all([
        this.fetchJson<RoadsGeom>(
          '/api/v1/geo/roads-geom',
          '/geo/roads-geom.json'
        ),
        this.fetchJson<Record<string, RoadMeta>>(
          '/api/v1/geo/roads-meta',
          '/geo/roads-meta.json'
        ),
        this.fetchJson<Record<string, RoadTuple[]>>(
          '/api/v1/geo/roads-index',
          '/geo/roads-by-area.json'
        ),
        this.loadAreaNames(), // area labels come from here in road mode too
      ]).then(([geom, meta, byArea]) => {
        this.roadsGeom = geom;
        this.roadsMeta = meta;
        this.roadsByArea = byArea;
        this.roadNameIdx = this.roadAreaIdx = null;
        return this.applyRoadModels();
      });
    }
    return this.roadsP;
  }

  /** DB-stored geometry overrides (merged roads): the DB wins over the
   *  static asset, same standard as the building models. */
  private applyRoadModels(): Promise<void> {
    return fetch('/api/v1/geo/roads/models')
      .then((r) => (r.ok ? r.json() : []))
      .then((rows: { gId: number; model: string }[]) => {
        for (const row of rows || []) {
          try {
            const entry = JSON.parse(row.model) as RoadsGeom[string];
            if (this.roadsGeom && entry)
              this.roadsGeom[String(row.gId)] = entry;
          } catch {
            /* bad doc — keep the asset geometry */
          }
        }
      })
      .catch(() => undefined);
  }

  /** In-memory mirror of the DB roads merge (called after the API applies
   *  it): the primary road takes every line, the merged-away ids vanish. */
  mergeRoadGeomLocal(primaryId: string, otherIds: string[]): void {
    const g = this.roadsGeom;
    const p = g?.[primaryId];
    if (!g || !p) return;
    let lines = (p[1] || []).slice();
    for (const id of otherIds) {
      const o = g[id];
      if (o && o[1]) lines = lines.concat(o[1]);
      delete g[id];
      if (this.roadsMeta) delete this.roadsMeta[id];
    }
    g[primaryId] = [p[0], lines] as RoadsGeom[string];
  }

  get geom(): RoadsGeom {
    return this.roadsGeom || {};
  }

  /** Outdoor polygons per oId ([catIdx, rings]) — legacy _OUTDOOR_GEOM,
   *  extracted to shared-assets (dashboard outdoor↔map interactivity). */
  private outdoorGeomD: Record<string, [number, [number, number][][]]> | null =
    null;
  private outdoorGeomP: Promise<void> | null = null;
  loadOutdoorGeom(): Promise<void> {
    if (this.outdoorGeomD) return Promise.resolve();
    if (!this.outdoorGeomP) {
      this.outdoorGeomP = fetch('/geo/outdoor-geom.json')
        .then((r) => r.json())
        .then((g: Record<string, [number, [number, number][][]]>) => {
          this.outdoorGeomD = g;
        })
        .catch(() => undefined);
    }
    return this.outdoorGeomP;
  }
  get outdoorGeom(): Record<string, [number, [number, number][][]]> {
    return this.outdoorGeomD || {};
  }
  get meta(): Record<string, RoadMeta> {
    return this.roadsMeta || {};
  }

  /** Legacy _roadWidthMeters: META.width_m if > 0, else class table (index 13 fallback). */
  roadWidthMeters(rId: string, hwIdx: number): number {
    const m = this.meta[rId];
    if (m && typeof m.width_m === 'number' && m.width_m > 0) return m.width_m;
    return HW_DEFAULT_WIDTH[hwIdx] ?? HW_DEFAULT_WIDTH[13];
  }

  /** rId → first area / first non-empty name, over the same per-area
   *  iteration order the old linear scans used. Built once per index load —
   *  the per-call scans went quadratic when the fleet loop asked for 40k
   *  street-camera names against 174k roads (minutes of main-thread freeze). */
  private roadNameIdx: Record<string, string> | null = null;
  private roadAreaIdx: Record<string, string> | null = null;

  private roadIdx(): {
    name: Record<string, string>;
    area: Record<string, string>;
  } {
    if (!this.roadsByArea) return { name: {}, area: {} }; // never cache empty
    if (!this.roadNameIdx || !this.roadAreaIdx) {
      const name: Record<string, string> = {};
      const area: Record<string, string> = {};
      const byArea = this.roadsByArea;
      for (const code of Object.keys(byArea)) {
        for (const r of byArea[code]) {
          const id = String(r[0]);
          if (!(id in area)) area[id] = code;
          if (r[1] && !(id in name)) name[id] = r[1];
        }
      }
      this.roadNameIdx = name;
      this.roadAreaIdx = area;
    }
    return { name: this.roadNameIdx, area: this.roadAreaIdx };
  }

  /** Legacy _roadAreaCode — first area whose tuples contain the road. */
  roadAreaCode(rId: string): string {
    return this.roadIdx().area[String(rId)] || '';
  }

  /** Legacy _ROADS_META name, else _roadNameFromByArea, else ''. */
  roadName(rId: string): string {
    const m = this.meta[rId] as { name?: string } | undefined;
    if (m && m.name) return String(m.name);
    return this.roadIdx().name[String(rId)] || '';
  }

  /** Legacy getAreaLabel: community name, '#code' fallback. */
  areaLabel(code: string): string {
    const n = this.areaNames && this.areaNames[String(code)];
    return n || '#' + code;
  }
}
