// libs/micropolis/src/lib/modules/shared-module/services/fake-camera.service.ts
// The dummy YouTube fleet, database-backed (Amjad 2026-07-14): the backend
// seeded the legacy 151,852-camera expansion into SQL Server; the dashboard
// «فيك كاميرا» tab manages the rows and the map app renders the dataset, so
// a delete in the tab disappears from the home page on its next load.
// '/api' is proxied to the Spring backend in dev (proxy.conf.json) and by
// nginx in docker — same-origin in both.
import { Injectable, signal } from '@angular/core';

/** compact dataset tuple:
 *  [id, kind, name, areaCode, gId, floor, bLng, bLat, rId, lng, lat,
 *   vIdx, cat, venue, stream] */
export type FakeCamTuple = [
  string,
  string,
  string,
  string,
  string | null,
  number | null,
  number | null,
  number | null,
  string | null,
  number | null,
  number | null,
  number | null,
  number | null,
  string | null,
  string | null
];

export interface FakeCameraRow {
  id: string;
  kind: 'in' | 'st' | 'out';
  name: string;
  areaCode: string;
  gId?: string | null;
  floor?: number | null;
  bLng?: number | null;
  bLat?: number | null;
  rId?: string | null;
  lng?: number | null;
  lat?: number | null;
  vIdx?: number | null;
  cat?: number | null;
  venue?: string | null;
  stream?: string | null;
}

export interface FakeCameraPage {
  content: FakeCameraRow[];
  totalElements: number;
  totalPages: number;
  number: number;
}

const BASE = '/api/v1/fake-cameras';

@Injectable({ providedIn: 'root' })
export class FakeCameraService {
  /** sidebar count — null until the backend answers (legacy async-blank). */
  readonly count = signal<number | null>(null);
  private countKicked = false;

  loadCount(): void {
    if (this.countKicked) return;
    this.countKicked = true;
    this.refreshCount();
  }

  refreshCount(): void {
    void fetch(BASE + '/count')
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { count?: number } | null) => {
        if (j && typeof j.count === 'number') this.count.set(j.count);
      })
      .catch(() => undefined);
  }

  /** the whole fleet for the map — throws when the backend is unreachable
   *  (the caller falls back to the static dataset). */
  async dataset(): Promise<FakeCamTuple[]> {
    const r = await fetch(BASE + '/dataset');
    if (!r.ok) throw new Error('fake-cameras dataset unavailable');
    return (await r.json()) as FakeCamTuple[];
  }

  async page(
    page: number,
    size: number,
    q: string,
    area: string
  ): Promise<FakeCameraPage> {
    const u = new URLSearchParams({
      page: String(page),
      size: String(size),
      q,
      area,
    });
    const r = await fetch(BASE + '?' + u.toString());
    if (!r.ok) throw new Error('fake-cameras page unavailable');
    return (await r.json()) as FakeCameraPage;
  }

  async remove(id: string): Promise<boolean> {
    try {
      const r = await fetch(BASE + '/' + encodeURIComponent(id), {
        method: 'DELETE',
      });
      if (r.ok) this.refreshCount();
      return r.ok;
    } catch {
      return false;
    }
  }
}
