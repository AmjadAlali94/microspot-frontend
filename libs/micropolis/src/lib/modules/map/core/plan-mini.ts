// libs/micropolis/src/lib/modules/map/core/plan-mini.ts
// Framework-free floor-plan helpers shared by the drawer building mode
// (checkpoint 2a) and the right panel (checkpoint 2b). Straight ports of
// legacy map-main.js: `_bldpFloors` / `_bldpFloorLabel` / `_bldpFloorName`
// (1842-1847 / 1941), `_bldPointInPoly` + `_bldpCamPlace` (1509-1527),
// `_bldpFpRings` (1947-1962), `_bldpMiniSVG` (1963-2010) and
// `_bldpFootprintM2` (1928-1940).
import { BuildingModel } from './models/building.model';

/** Structural view over a stored plan element (plans doc values). */
export interface MiniPlanElement {
  type?: string;
  name?: string;
  facility?: string;
  x?: number;
  y?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  ring?: [number, number][];
}

/**
 * 'G' for floor 1, else the storey number (legacy `_bldpFloorLabel`).
 * Pass a translate fn to localise the ground abbreviation ('G' →
 * MAP.GROUND_SHORT); the numeric storeys are language-neutral. Without it
 * the English literal is returned (framework-free callers stay safe).
 */
export function floorLabel(fl: number, t?: (key: string) => string): string {
  return fl === 1 ? (t ? t('MAP.GROUND_SHORT') : 'G') : String(fl - 1);
}

/**
 * 'Ground' / 'Floor N' (legacy `_bldpFloorName`). Pass a translate fn to
 * localise ('Ground' → MAP.GROUND, 'Floor N' → MAP.FLOOR + ' ' + n — the
 * same shape plan-editor.component.html:25 uses). Without it the English
 * literal is returned (framework-free callers stay safe).
 */
export function floorName(fl: number, t?: (key: string) => string): string {
  if (fl === 1) return t ? t('MAP.GROUND') : 'Ground';
  return (t ? t('MAP.FLOOR') : 'Floor') + ' ' + (fl - 1);
}

/** Numeric floors that actually hold elements, ascending (`_bldpFloors`). */
export function plansFloors(
  plans: Record<string, MiniPlanElement[] | undefined>
): number[] {
  return Object.keys(plans)
    .map((n) => parseInt(n, 10))
    .filter((n) => !isNaN(n))
    .filter((fl) => (plans[String(fl)] || []).length > 0)
    .sort((a, b) => a - b);
}

/** Ray-cast point-in-polygon (legacy `_bldPointInPoly`). */
export function pointInPoly(
  x: number,
  y: number,
  ring: [number, number][]
): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0],
      yi = ring[i][1],
      xj = ring[j][0],
      yj = ring[j][1];
    if (
      yi > y !== yj > y &&
      x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-9) + xi
    )
      inside = !inside;
  }
  return inside;
}

/** Room + facility a camera element sits in (legacy `_bldpCamPlace`). */
export function camPlace(
  els: MiniPlanElement[],
  cam: MiniPlanElement
): { room: string; facility: string } | null {
  for (const r of els) {
    if (
      r &&
      r.type === 'room' &&
      r.ring &&
      r.ring.length >= 3 &&
      cam.x != null &&
      cam.y != null &&
      pointInPoly(cam.x, cam.y, r.ring)
    ) {
      return { room: r.name || 'Room', facility: r.facility || '' };
    }
  }
  return null;
}

/**
 * Building FOOTPRINT rings intersecting a floor's height band — the boundary
 * every floor drawing gets so a sparse floor still reads as a bounded shape
 * (legacy `_bldpFpRings`, same clip rule as the stage slab, v1063/v1094).
 * Null until the async model lands — callers re-run on the sync fan-out.
 */
export function floorFpRings(
  model: BuildingModel | null,
  fl: number
): [number, number][][] | null {
  if (!model || !model.polys || !fl) return null;
  const fc = Math.max(1, model.floorCount || 1);
  const fh = model.maxH / fc;
  const base = (fl - 1) * fh,
    top = fl * fh;
  const rings: [number, number][][] = [];
  for (const p of model.polys) {
    if (!p.ring || p.ring.length < 3) continue;
    if (!(p.height > base && (p.minHeight || 0) < top)) continue;
    rings.push(p.ring);
  }
  return rings.length ? rings : null;
}

/**
 * 56×34 mini SVG of a floor's elements for the floors rows (viewer-stack
 * style) — verbatim port of legacy `_bldpMiniSVG`: footprint boundary first
 * beneath the drawn elements, rooms as faint fills, walls as bright lines,
 * stairs as dashed amber rects. Returns '' when the floor is empty.
 */
export function buildFloorMiniSvg(
  els: MiniPlanElement[],
  fpRings: [number, number][][] | null
): string {
  const pts: [number, number][] = [];
  for (const el of els) {
    if (!el) continue;
    if (el.ring) for (const q of el.ring) pts.push(q);
    if (el.x1 != null) {
      pts.push([el.x1, el.y1 as number]);
      pts.push([el.x2 as number, el.y2 as number]);
    }
    if (el.type === 'camera' && el.x != null) pts.push([el.x, el.y as number]);
  }
  if (fpRings) for (const ring of fpRings) for (const q of ring) pts.push(q);
  if (!pts.length) return '';
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const fw = maxX - minX || 1,
    fh = maxY - minY || 1;
  const W = 56,
    H = 34,
    PAD = 4;
  const sc = Math.min((W - 2 * PAD) / fw, (H - 2 * PAD) / fh);
  const offX = (W - fw * sc) / 2,
    offY = (H - fh * sc) / 2;
  const X = (x: number) => ((x - minX) * sc + offX).toFixed(1);
  const Y = (y: number) => ((maxY - y) * sc + offY).toFixed(1);
  let svg = '';
  if (fpRings) {
    for (const ring of fpRings) {
      let d = '';
      ring.forEach((q, i) => {
        d += (i ? 'L' : 'M') + X(q[0]) + ',' + Y(q[1]) + ' ';
      });
      svg +=
        '<path d="' +
        d +
        'Z" fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.30)" stroke-width="0.8"/>';
    }
  }
  for (const el of els) {
    if (el && el.type === 'room' && el.ring && el.ring.length >= 3) {
      let d = '';
      el.ring.forEach((q, i) => {
        d += (i ? 'L' : 'M') + X(q[0]) + ',' + Y(q[1]) + ' ';
      });
      svg +=
        '<path d="' +
        d +
        'Z" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.35)" stroke-width="0.7"/>';
    } else if (el && el.type === 'wall') {
      svg +=
        '<line x1="' +
        X(el.x1 as number) +
        '" y1="' +
        Y(el.y1 as number) +
        '" x2="' +
        X(el.x2 as number) +
        '" y2="' +
        Y(el.y2 as number) +
        '" stroke="rgba(255,255,255,0.55)" stroke-width="0.9" stroke-linecap="round"/>';
    } else if (el && el.type === 'stairs') {
      svg +=
        '<rect x="' +
        Math.min(+X(el.x1 as number), +X(el.x2 as number)) +
        '" y="' +
        Math.min(+Y(el.y1 as number), +Y(el.y2 as number)) +
        '" width="' +
        Math.abs(+X(el.x2 as number) - +X(el.x1 as number)) +
        '" height="' +
        Math.abs(+Y(el.y2 as number) - +Y(el.y1 as number)) +
        '" fill="none" stroke="rgba(245,158,11,0.6)" stroke-width="0.7" stroke-dasharray="1.5,1.5"/>';
    }
  }
  return (
    '<svg viewBox="0 0 ' +
    W +
    ' ' +
    H +
    '" xmlns="http://www.w3.org/2000/svg">' +
    svg +
    '</svg>'
  );
}

/**
 * Shoelace m² over the ground-level footprint rings, like the viewer's m²
 * card (legacy `_bldpFootprintM2`) — feeds the stage hero's footprint chip.
 */
export function footprintM2(model: BuildingModel | null): number {
  if (!model || !model.polys) return 0;
  let area = 0;
  for (const p of model.polys) {
    if (!p.ring || p.ring.length < 3) continue;
    if ((p.minHeight || 0) > 0.5) continue;
    let a = 0;
    for (let i = 0; i < p.ring.length; i++) {
      const j = (i + 1) % p.ring.length;
      a += p.ring[i][0] * p.ring[j][1] - p.ring[j][0] * p.ring[i][1];
    }
    area += Math.abs(a) / 2;
  }
  return Math.round(area);
}
