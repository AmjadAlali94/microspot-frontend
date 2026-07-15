import { Injectable } from '@angular/core';

export interface PlaceHit {
  name: string;
  ctx: string;
  lat: number;
  lon: number;
  cls: string;
  type: string;
}

/**
 * Nominatim search shared by BOTH wizard search boxes (D5): the drawer's
 * places section had a sequence guard, the road-mode map search didn't —
 * a slow stale response could overwrite newer results. One guarded
 * implementation now serves both. Query params are the legacy ones verbatim
 * (jsonv2, Dubai viewbox bounded, accept-language en,ar).
 */
@Injectable({ providedIn: 'root' })
export class PlaceSearchService {
  private seq = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  /**
   * Debounced search. Resolves null when the query is too short, superseded
   * by a newer call, or the request failed (legacy renders "no section" /
   * an inline error — the caller decides).
   */
  search(
    q: string,
    opts?: { limit?: number; debounceMs?: number; minLen?: number }
  ): Promise<PlaceHit[] | null> {
    const limit = opts?.limit ?? 5;
    const debounceMs = opts?.debounceMs ?? 350;
    const minLen = opts?.minLen ?? 3;
    if (this.timer) clearTimeout(this.timer);
    const mySeq = ++this.seq;
    const query = (q || '').trim();
    if (query.length < minLen) return Promise.resolve(null);
    return new Promise((resolve) => {
      this.timer = setTimeout(async () => {
        try {
          const url =
            'https://nominatim.openstreetmap.org/search?format=jsonv2' +
            '&q=' +
            encodeURIComponent(query) +
            '&viewbox=54.8,25.4,55.6,24.7&bounded=1&addressdetails=1' +
            '&limit=' +
            limit +
            '&accept-language=en,ar';
          const r = await fetch(url, {
            headers: { Accept: 'application/json' },
          });
          if (mySeq !== this.seq) return resolve(null); // superseded mid-flight
          if (!r.ok) return resolve(null);
          const feats = await r.json();
          if (mySeq !== this.seq) return resolve(null); // superseded during parse
          resolve(
            (feats || []).map((f: Record<string, unknown>) => {
              const dn = String(f['display_name'] || '');
              const parts = dn.split(',').map((s) => s.trim());
              return {
                name: String(f['name'] || parts[0] || 'Unnamed'),
                ctx: parts.slice(1, 4).join(', '),
                lat: parseFloat(String(f['lat'])),
                lon: parseFloat(String(f['lon'])),
                cls: String(f['class'] || ''),
                type: String(f['type'] || ''),
              } as PlaceHit;
            })
          );
        } catch {
          if (mySeq === this.seq) resolve(null);
        }
      }, debounceMs);
    });
  }
}
