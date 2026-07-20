// libs/micropolis/src/lib/modules/map/services/geo-index.service.ts
// Community/sector geo index — folds map-main.js DUBAI_COMMUNITIES_GEOJSON +
// SECTOR_INFO + AREA_FEATURE_BY_ID + _ctAreaName + dashboard.js _camAreaPath
// (getBaseName grouping). Loads /geo/communities.json lazily. Provides area
// names, the sector/district path per area, and boundary feature sets for the
// area/sector/group rows the drawer draws.
import { Injectable } from '@angular/core';
import {
  AreaTreeNode,
  CommunityFeature,
  SECTOR_INFO,
} from '../../shared-module/models/geo.model';
import { GeoAreasService } from '../../shared-module/services/geo-areas.service';

export interface AreaPath {
  sectorId: string;
  sectorName: string;
  groupBase: string | null;
  commName: string;
}

@Injectable({ providedIn: 'root' })
export class GeoIndexService {
  private feats: CommunityFeature[] | null = null;
  private loadP: Promise<void> | null = null;
  private byCode = new Map<string, CommunityFeature>();
  private pathByCode = new Map<string, AreaPath>();

  constructor(private geoAreas: GeoAreasService) {}

  /** Load once; safe to call repeatedly. The DB attributes (edited names +
   *  draw colours) load alongside so boundaries paint with them. */
  load(): Promise<void> {
    if (this.feats) return Promise.resolve();
    if (this.loadP) return this.loadP;
    this.loadP = Promise.all([
      fetch('/geo/communities.json')
        .then((r) => r.json())
        .then((j: { features?: CommunityFeature[] }) => {
          this.feats = j.features || [];
          this.index();
        })
        .catch(() => {
          this.feats = [];
        }),
      this.geoAreas.load(), // never rejects — offline = static defaults
    ]).then(() => undefined);
    return this.loadP;
  }

  get features(): CommunityFeature[] {
    return this.feats || [];
  }

  /** legacy getBaseName — strip ordinals/industrial/trailing number. */
  baseName(name: string): string {
    let s = name;
    s = s.replace(
      /\s+IND\.(FIRST|SECOND|THIRD|FOURTH|FIFTH|SIXTH|SEVENTH|EIGHTH|NINTH|TENTH)\s*$/i,
      ''
    );
    s = s.replace(
      /\s+IND\.?\s+(FIRST|SECOND|THIRD|FOURTH|FIFTH|SIXTH|SEVENTH|EIGHTH|NINTH|TENTH)\s*$/i,
      ''
    );
    s = s.replace(
      /\s+INDUSTRIAL\s+(FIRST|SECOND|THIRD|FOURTH|FIFTH|SIXTH|SEVENTH|EIGHTH|NINTH|TENTH)\s*$/i,
      ''
    );
    s = s.replace(
      /\s+(FIRST|SECOND|THIRD|FOURTH|FIFTH|SIXTH|SEVENTH|EIGHTH|NINTH|TENTH)\s*$/i,
      ''
    );
    s = s.replace(/\s+\d+\s*$/, '');
    return s.trim();
  }

  areaName(code: string | number): string {
    const f = this.byCode.get(String(code));
    if (f && f.properties.n) return f.properties.n;
    return code ? 'Area #' + code : 'Other areas';
  }

  /** sector/district path for a community code (dashboard _camAreaPath). */
  path(code: string | number): AreaPath {
    return (
      this.pathByCode.get(String(code)) || {
        sectorId: '—',
        sectorName: 'Other areas',
        groupBase: null,
        commName: '',
      }
    );
  }

  /** boundary features for a leaf community (area_<c>). */
  areaBoundary(code: string): CommunityFeature[] {
    const f = this.byCode.get(String(code));
    return f ? [f] : [];
  }

  /** every community in a sector. */
  sectorBoundary(sectorId: string): CommunityFeature[] {
    return this.features.filter(
      (f) => String(f.properties.s) === String(sectorId)
    );
  }

  /** every community in a sector sharing a base name (a "district" group). */
  groupBoundary(sectorId: string, base: string): CommunityFeature[] {
    return this.features.filter(
      (f) =>
        String(f.properties.s) === String(sectorId) &&
        this.baseName(f.properties.n) === base
    );
  }

  sectorName(sectorId: string | number): string {
    const s = SECTOR_INFO[Number(sectorId)];
    return s ? s.name : 'Sector ' + sectorId;
  }

  /** THE canonical areas tree — Sector → District group → Community (the
   *  exact structure of the Areas table, which is the single source of truth
   *  for the hierarchy). Names prefer the DB (GeoAreasService) with the
   *  static props as fallback. Consumers MUST use this instead of deriving
   *  their own areas tree (Amjad 2026-07-16). */
  areaTree(): AreaTreeNode[] {
    const out: AreaTreeNode[] = [];
    for (const sid of Object.keys(SECTOR_INFO)
      .map(Number)
      .sort((a, b) => a - b)) {
      const feats = this.features.filter((f) => Number(f.properties.s) === sid);
      if (!feats.length) continue;
      const districts = new Map<string, CommunityFeature[]>();
      const loose: CommunityFeature[] = [];
      for (const f of feats) {
        const base = this.path(f.properties.c).groupBase;
        if (base) {
          if (!districts.has(base)) districts.set(base, []);
          districts.get(base)!.push(f);
        } else {
          loose.push(f);
        }
      }
      const leaf = (f: CommunityFeature): AreaTreeNode => ({
        label: this.geoAreas.area(f.properties.c)?.nameEn || f.properties.n,
        value: String(f.properties.c),
      });
      const children: AreaTreeNode[] = [];
      for (const [base, list] of districts) {
        children.push({
          label: base,
          children: list
            .map(leaf)
            .sort((a, b) => a.label.localeCompare(b.label)),
        });
      }
      for (const f of loose) children.push(leaf(f));
      children.sort((a, b) => a.label.localeCompare(b.label));
      out.push({
        label: this.geoAreas.sector(sid)?.nameEn ?? SECTOR_INFO[sid].name,
        children,
      });
    }
    return out;
  }

  /** centroid of one community feature (largest ring for MultiPolygon). */
  featureCentroid(f: CommunityFeature): [number, number] {
    const ringOf = (coords: number[][][]): number[][] => coords[0];
    let ring: number[][];
    if (f.geometry.type === 'Polygon') {
      ring = ringOf(f.geometry.coordinates as number[][][]);
    } else {
      let largest = (f.geometry.coordinates as number[][][][])[0];
      for (const poly of f.geometry.coordinates as number[][][][]) {
        if (poly[0].length > largest[0].length) largest = poly;
      }
      ring = ringOf(largest);
    }
    let sLng = 0,
      sLat = 0;
    for (const [lng, lat] of ring) {
      sLng += lng;
      sLat += lat;
    }
    return [sLng / ring.length, sLat / ring.length];
  }

  multiCentroid(feats: CommunityFeature[]): [number, number] | undefined {
    if (!feats.length) return undefined;
    let sLng = 0,
      sLat = 0;
    for (const f of feats) {
      const c = this.featureCentroid(f);
      sLng += c[0];
      sLat += c[1];
    }
    return [sLng / feats.length, sLat / feats.length];
  }

  /** boundary features for the map source — cloned with `name` + `color`
   *  props for the label + data-driven paint (legacy AREA_BOUNDARIES carried
   *  the display name; colour comes from the DB now — Amjad 2026-07-16 — with
   *  the sector default as the offline fallback). */
  displayFeatures(feats: CommunityFeature[]): GeoJSON.Feature[] {
    return feats.map((f) => ({
      type: 'Feature',
      properties: {
        name: this.geoAreas.area(f.properties.c)?.nameEn || f.properties.n,
        color:
          this.geoAreas.colorFor(f.properties.c) ??
          SECTOR_INFO[Number(f.properties.s)]?.color,
      },
      geometry: f.geometry as GeoJSON.Geometry,
    }));
  }

  private index(): void {
    const feats = this.feats || [];
    // per-sector base-name counts → a group is real only when 2+ share a base
    const countBySector: Record<string, Record<string, number>> = {};
    for (const f of feats) {
      const sec = String(f.properties.s);
      const base = this.baseName(f.properties.n);
      (countBySector[sec] || (countBySector[sec] = {}))[base] =
        (countBySector[sec][base] || 0) + 1;
    }
    for (const f of feats) {
      const p = f.properties;
      this.byCode.set(String(p.c), f);
      const sec = String(p.s);
      const base = this.baseName(p.n);
      const isGroup = !!(countBySector[sec] && countBySector[sec][base] > 1);
      this.pathByCode.set(String(p.c), {
        sectorId: sec,
        sectorName: this.sectorName(sec),
        groupBase: isGroup ? base : null,
        commName: p.n,
      });
    }
  }
}
