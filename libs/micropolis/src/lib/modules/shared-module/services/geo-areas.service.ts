// libs/micropolis/src/lib/modules/shared-module/services/geo-areas.service.ts
// Dubai areas attributes (sectors + communities) — names EN/AR + draw colour,
// DATABASE-backed (Amjad 2026-07-16): GET /api/v1/geo/areas feeds both the
// Areas dashboard tab and the home map's boundary colours; edits persist via
// the PUT/bulk endpoints. Offline fallback = the static defaults (SECTOR_INFO
// + communities.json props), so the maps keep working without the backend.
import { Injectable } from '@angular/core';

export interface SectorRec {
  s: number;
  nameEn: string;
  nameAr: string;
  color: string;
}

export interface AreaRec {
  code: number;
  sector: number;
  nameEn: string;
  nameAr: string | null;
  color: string;
}

@Injectable({ providedIn: 'root' })
export class GeoAreasService {
  /** true once /api/v1/geo/areas answered — edits then persist. */
  dbMode = false;

  private sectorsByNum = new Map<number, SectorRec>();
  private areasByCode = new Map<number, AreaRec>();
  private loadP: Promise<boolean> | null = null;

  /** Load once; safe to call repeatedly (both apps call at boot). */
  load(): Promise<boolean> {
    if (this.loadP) return this.loadP;
    this.loadP = fetch('/api/v1/geo/areas')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('areas api down'))))
      .then((j: { sectors: SectorRec[]; areas: AreaRec[] }) => {
        this.sectorsByNum.clear();
        this.areasByCode.clear();
        for (const s of j.sectors || []) this.sectorsByNum.set(s.s, s);
        for (const a of j.areas || []) this.areasByCode.set(a.code, a);
        this.dbMode = true;
        return true;
      })
      .catch(() => {
        this.dbMode = false; // static fallback — callers keep their defaults
        return false;
      });
    return this.loadP;
  }

  sector(s: number): SectorRec | undefined {
    return this.sectorsByNum.get(s);
  }

  area(code: number | string): AreaRec | undefined {
    return this.areasByCode.get(Number(code));
  }

  /** draw colour for a community (undefined when the DB is offline). */
  colorFor(code: number | string): string | undefined {
    return this.areasByCode.get(Number(code))?.color;
  }

  // ── mutations (persist + update the local cache) ───────────────────────────
  async saveSector(
    s: number,
    patch: { nameEn?: string; nameAr?: string; color?: string },
    cascadeColor: boolean
  ): Promise<boolean> {
    try {
      const r = await fetch(
        '/api/v1/geo/areas/sectors/' + s + '?cascade=' + cascadeColor,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        }
      );
      if (!r.ok) return false;
      const saved = (await r.json()) as SectorRec;
      this.sectorsByNum.set(saved.s, saved);
      if (cascadeColor && patch.color) {
        for (const a of this.areasByCode.values())
          if (a.sector === s) a.color = patch.color;
      }
      return true;
    } catch {
      return false;
    }
  }

  async saveArea(
    code: number,
    patch: { nameEn?: string; nameAr?: string; color?: string }
  ): Promise<boolean> {
    try {
      const r = await fetch('/api/v1/geo/areas/communities/' + code, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (!r.ok) return false;
      const saved = (await r.json()) as AreaRec;
      this.areasByCode.set(saved.code, saved);
      return true;
    } catch {
      return false;
    }
  }

  /** recolour a set of communities (district-group cascade). */
  async bulkColor(codes: number[], color: string): Promise<boolean> {
    try {
      const r = await fetch('/api/v1/geo/areas/bulk-color', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codes, color }),
      });
      if (!r.ok) return false;
      const saved = (await r.json()) as AreaRec[];
      for (const a of saved) this.areasByCode.set(a.code, a);
      return true;
    } catch {
      return false;
    }
  }
}
