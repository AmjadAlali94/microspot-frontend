// libs/micropolis/src/lib/modules/map/core/plan-geometry.ts
// Plan-editor geometry helpers — VERBATIM port of dash-building3d.js
// 4793–4847 (floor polygons band filter + perimeter wall synthesis +
// offsetRingOut), 5726–5871 (ring/segment utils + wall clip/split/subdivide),
// 5883–5965 (signedArea/wallToPolyline/clipSegToPolys/closestOnSeg/wallLength),
// 5967–6060 (doors as wall openings + door snap/hit). Pure functions — editor
// state passed in explicitly. Feeds p3d-build helpers + the 3b canvas editor.
import { PlanEl } from './p3d-build';

type Ring = number[][];
export interface FloorPoly {
  ring?: Ring;
  height?: number;
  minHeight?: number;
}

export function ringCentroid(ring: Ring): [number, number] {
  let sx = 0,
    sy = 0;
  for (const p of ring) {
    sx += p[0];
    sy += p[1];
  }
  return [sx / ring.length, sy / ring.length];
}

/** Shoelace, absolute, m². */
export function ringArea(ring: Ring): number {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    a += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);
  }
  return Math.abs(a / 2);
}

export function pointInRing(px: number, py: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0],
      yi = ring[i][1];
    const xj = ring[j][0],
      yj = ring[j][1];
    const intersect =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** t along A→B where it crosses C→D, else null (v495). */
export function segIntersectT(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): number | null {
  const rx = bx - ax,
    ry = by - ay;
  const sx = dx - cx,
    sy = dy - cy;
  const denom = rx * sy - ry * sx;
  if (Math.abs(denom) < 1e-12) return null;
  const qpx = cx - ax,
    qpy = cy - ay;
  const t = (qpx * sy - qpy * sx) / denom;
  const u = (qpx * ry - qpy * rx) / denom;
  if (u < -1e-9 || u > 1 + 1e-9) return null;
  if (t < -1e-9 || t > 1 + 1e-9) return null;
  return t;
}

export function signedArea(ring: Ring): number {
  let s = 0;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    s += ring[i][0] * ring[j][1] - ring[j][0] * ring[i][1];
  }
  return s / 2;
}

/** Wall → polyline; beziers sampled at N=10 (quadratic or cubic). */
export function wallToPolyline(el: PlanEl): Ring {
  const ax = el.x1!,
    ay = el.y1!,
    bx = el.x2!,
    by = el.y2!;
  const hasCurve =
    (el.c1x != null && el.c1y != null) || (el.c2x != null && el.c2y != null);
  if (!hasCurve)
    return [
      [ax, ay],
      [bx, by],
    ];
  const c1x = el.c1x,
    c1y = el.c1y,
    c2x = el.c2x,
    c2y = el.c2y;
  const isCubic = c1x != null && c2x != null;
  const pts: Ring = [];
  const N = 10;
  for (let i = 0; i <= N; i++) {
    const t = i / N,
      mt = 1 - t;
    let px: number, py: number;
    if (isCubic) {
      px =
        mt * mt * mt * ax +
        3 * mt * mt * t * c1x! +
        3 * mt * t * t * c2x! +
        t * t * t * bx;
      py =
        mt * mt * mt * ay +
        3 * mt * mt * t * c1y! +
        3 * mt * t * t * c2y! +
        t * t * t * by;
    } else {
      const ccx = c1x != null ? c1x : c2x!;
      const ccy = c1y != null ? c1y : c2y!;
      px = mt * mt * ax + 2 * mt * t * ccx + t * t * bx;
      py = mt * mt * ay + 2 * mt * t * ccy + t * t * by;
    }
    pts.push([px, py]);
  }
  return pts;
}

/** closest point on AB to P → [qx, qy, distance]. */
export function closestOnSeg(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): [number, number, number] {
  const dx = bx - ax,
    dy = by - ay;
  const L2 = dx * dx + dy * dy;
  if (L2 < 1e-12) return [ax, ay, Math.hypot(px - ax, py - ay)];
  let t = ((px - ax) * dx + (py - ay) * dy) / L2;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const qx = ax + t * dx,
    qy = ay + t * dy;
  return [qx, qy, Math.hypot(px - qx, py - qy)];
}

/** wall length along the flattened polyline (curves measured on the curve). */
export function wallLength(el: PlanEl): number {
  const pts = wallToPolyline(el);
  let L = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    L += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  }
  return L;
}

/** clip segment to polys → inside [x1,y1,x2,y2] sub-segments. */
export function clipSegToPolys(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  polys: FloorPoly[]
): number[][] {
  const ts = [0, 1];
  for (const poly of polys) {
    const ring = poly.ring!;
    const N = ring.length;
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      const t = segIntersectT(
        ax,
        ay,
        bx,
        by,
        ring[i][0],
        ring[i][1],
        ring[j][0],
        ring[j][1]
      );
      if (t != null && t > 1e-6 && t < 1 - 1e-6) ts.push(t);
    }
  }
  ts.sort((p, q) => p - q);
  const out: number[][] = [];
  for (let i = 0; i < ts.length - 1; i++) {
    const t0 = ts[i],
      t1 = ts[i + 1];
    if (t1 - t0 < 1e-6) continue;
    const mt = (t0 + t1) / 2;
    const mx = ax + (bx - ax) * mt,
      my = ay + (by - ay) * mt;
    let inside = false;
    for (const poly of polys) {
      if (poly.ring && pointInRing(mx, my, poly.ring)) {
        inside = true;
        break;
      }
    }
    if (!inside) continue;
    out.push([
      ax + (bx - ax) * t0,
      ay + (by - ay) * t0,
      ax + (bx - ax) * t1,
      ay + (by - ay) * t1,
    ]);
  }
  return out;
}

/** push a ring outward radially by d metres (never self-intersects). */
export function offsetRingOut(ring: Ring, d: number): Ring {
  let r = ring.slice();
  if (r.length > 3) {
    const a = r[0],
      z = r[r.length - 1];
    if (Math.abs(a[0] - z[0]) < 1e-6 && Math.abs(a[1] - z[1]) < 1e-6) r.pop();
  }
  if (r.length < 3) return ring;
  let cx = 0,
    cy = 0;
  for (const p of r) {
    cx += p[0];
    cy += p[1];
  }
  cx /= r.length;
  cy /= r.length;
  return r.map((p) => {
    const dx = p[0] - cx,
      dy = p[1] - cy;
    const l = Math.hypot(dx, dy) || 1;
    return [p[0] + (dx / l) * d, p[1] + (dy / l) * d];
  });
}

/** footprint polygons intersecting a floor's height band (v496). */
export function floorPolygonsFor(
  localPolygons: FloorPoly[],
  floor: number,
  maxHeight: number,
  floorCount: number
): FloorPoly[] {
  if (!localPolygons || !localPolygons.length) return [];
  const floorH = maxHeight / Math.max(floorCount, 1);
  const yBot = (floor - 1) * floorH;
  const yTop = floor * floorH;
  return localPolygons.filter(
    (p) =>
      p.ring &&
      p.ring.length >= 2 &&
      (p.height || 0) > yBot &&
      (p.minHeight || 0) < yTop
  );
}

/** synthetic perimeter walls from the floor's footprint polygons (v495/v496). */
export function buildPerimeterWallsFor(polys: FloorPoly[]): PlanEl[] {
  const out: PlanEl[] = [];
  for (const p of polys) {
    if (!p.ring) continue;
    const N = p.ring.length;
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      const x1 = p.ring[i][0],
        y1 = p.ring[i][1];
      const x2 = p.ring[j][0],
        y2 = p.ring[j][1];
      if (Math.hypot(x2 - x1, y2 - y1) < 0.01) continue;
      out.push({ type: 'wall', x1, y1, x2, y2, _perimeter: true } as PlanEl);
    }
  }
  return out;
}

/** v495: subtract door spans from a wall at render time (data stays whole). */
export function subtractDoorsFromWall(
  wallEl: PlanEl & {
    _perimeter?: boolean;
    _capStart?: boolean;
    _capEnd?: boolean;
  },
  doors: PlanEl[]
): Array<{ x1: number; y1: number; x2: number; y2: number }> {
  const whole = {
    x1: wallEl.x1!,
    y1: wallEl.y1!,
    x2: wallEl.x2!,
    y2: wallEl.y2!,
  };
  if (wallEl._perimeter) return [whole];
  if (wallEl.c1x != null || wallEl.c2x != null) return [whole];
  if (!doors || !doors.length) return [whole];
  const ax = wallEl.x1!,
    ay = wallEl.y1!,
    bx = wallEl.x2!,
    by = wallEl.y2!;
  const L = Math.hypot(bx - ax, by - ay);
  if (L < 1e-6) return [whole];
  const ux = (bx - ax) / L,
    uy = (by - ay) / L;
  const ivs: number[][] = [];
  for (const d of doors) {
    if (d.x1 == null || d.x2 == null) continue;
    const proj = (px: number, py: number): [number, number] => {
      const t = (px - ax) * ux + (py - ay) * uy;
      const cx = ax + ux * t,
        cy = ay + uy * t;
      return [t, Math.hypot(px - cx, py - cy)];
    };
    const p0 = proj(d.x1, d.y1!),
      p1 = proj(d.x2, d.y2!);
    if (p0[1] > 0.3 || p1[1] > 0.3) continue;
    const lo = Math.max(0, Math.min(p0[0], p1[0]));
    const hi = Math.min(L, Math.max(p0[0], p1[0]));
    if (hi - lo > 0.05) ivs.push([lo, hi]);
  }
  if (!ivs.length) return [whole];
  ivs.sort((a, b) => a[0] - b[0]);
  const merged = [ivs[0].slice()];
  for (let i = 1; i < ivs.length; i++) {
    const last = merged[merged.length - 1];
    if (ivs[i][0] <= last[1] + 0.01) last[1] = Math.max(last[1], ivs[i][1]);
    else merged.push(ivs[i].slice());
  }
  const out: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  // legacy 6004–6010: pieces stay typed walls; a piece that keeps the
  // original start/end keeps its cap flag, door-jamb cuts get flat butts
  const mk = (s: number, e: number) => ({
    type: 'wall',
    x1: ax + ux * s,
    y1: ay + uy * s,
    x2: ax + ux * e,
    y2: ay + uy * e,
    _capStart: s <= 0.001 ? wallEl._capStart : false,
    _capEnd: e >= L - 0.001 ? wallEl._capEnd : false,
  });
  let cursor = 0;
  for (const [lo, hi] of merged) {
    if (lo - cursor > 0.02) out.push(mk(cursor, lo));
    cursor = hi;
  }
  if (L - cursor > 0.02) out.push(mk(cursor, L));
  return out;
}

/** doors-removed then footprint-clipped wall pieces (for the FOV blocker set). */
export function wallSegsForRender(
  wallEl: PlanEl,
  doors: PlanEl[],
  polys: FloorPoly[]
): Array<{ x1: number; y1: number; x2: number; y2: number }> {
  const out: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  for (const piece of subtractDoorsFromWall(wallEl, doors)) {
    if ((wallEl as { _perimeter?: boolean })._perimeter || !polys.length) {
      out.push(piece);
      continue;
    }
    for (const seg of clipSegToPolys(
      piece.x1,
      piece.y1,
      piece.x2,
      piece.y2,
      polys
    )) {
      out.push({ x1: seg[0], y1: seg[1], x2: seg[2], y2: seg[3] });
    }
  }
  return out;
}

export const DOOR_LENS = [1, 1.5, 2, 2.5];
export function doorSnapLen(raw: number, available: number): number {
  const fit = DOOR_LENS.filter((v) => v <= available + 0.01);
  if (!fit.length) return Math.max(0.3, available);
  let best = fit[0],
    bd = Infinity;
  for (const v of fit) {
    const d = Math.abs(v - Math.abs(raw));
    if (d < bd) {
      bd = d;
      best = v;
    }
  }
  return best;
}
