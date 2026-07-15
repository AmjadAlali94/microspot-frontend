import { PlanElement } from '../../../camera-wizard/core/models/camera.model';
import {
  FloorPoly,
  clipSegToPolys,
  pointInRing,
  segIntersectT,
  signedArea,
  wallToPolyline,
} from '../plan-geometry';
import { PlanCanvasState, PlanEnv } from './plan-canvas-state';

// The Room tool's shape builder — verbatim port of the legacy half-edge
// cell tracer (dash-building3d.js 6064–6313, v495): footprint edges +
// flattened walls → gap-heal (corner snap ≤0.6 m, axis extension ≤1.5 m,
// diagonal-safe only) → split at crossings → shared vertices → half-edge
// face walk → keep simple bounded faces, drop slivers (<0.25 m²) and
// wrapper faces around floating inner loops. Healing affects cell
// detection only — the drawn walls are untouched.

type Ring = number[][];

function interiorPoint(ring: Ring): [number, number] {
  let cx = 0,
    cy = 0;
  for (const p of ring) {
    cx += p[0];
    cy += p[1];
  }
  cx /= ring.length;
  cy /= ring.length;
  if (pointInRing(cx, cy, ring)) return [cx, cy];
  const n = ring.length;
  const xs: number[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const yi = ring[i][1],
      yj = ring[j][1];
    if (yi > cy !== yj > cy)
      xs.push(ring[i][0] + ((cy - yi) / (yj - yi)) * (ring[j][0] - ring[i][0]));
  }
  xs.sort((a, b) => a - b);
  let bestMid = cx,
    bestW = -1;
  for (let i = 0; i + 1 < xs.length; i += 2) {
    const w = xs[i + 1] - xs[i];
    if (w > bestW) {
      bestW = w;
      bestMid = (xs[i] + xs[i + 1]) / 2;
    }
  }
  return [bestMid, cy];
}

/** legacy _ringIsSimple — no two non-adjacent edges cross in their interiors. */
export function ringIsSimple(ring: Ring): boolean {
  const n = ring.length;
  if (n < 4) return true;
  for (let i = 0; i < n; i++) {
    const a = ring[i],
      b = ring[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // adjacent across the wrap
      const c = ring[j],
        d = ring[(j + 1) % n];
      const t1 = segIntersectT(a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1]);
      if (t1 == null) continue;
      const t2 = segIntersectT(c[0], c[1], d[0], d[1], a[0], a[1], b[0], b[1]);
      if (t2 == null) continue;
      if (t1 > 1e-6 && t1 < 1 - 1e-6 && t2 > 1e-6 && t2 < 1 - 1e-6)
        return false;
    }
  }
  return true;
}

/** legacy _traceFloorCells — enclosed cells (candidate rooms) as rings. */
export function traceFloorCells(
  walls: PlanElement[],
  polys: FloorPoly[]
): Ring[] {
  if (!polys.length) return [];

  // 1) raw segments: footprint edges + flattened wall segments
  const raw: number[][] = [];
  for (const p of polys) {
    const ring = p.ring as Ring | undefined;
    if (!ring) continue;
    const N = ring.length;
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      if (ring[i][0] === ring[j][0] && ring[i][1] === ring[j][1]) continue;
      raw.push([ring[i][0], ring[i][1], ring[j][0], ring[j][1]]);
    }
  }
  const GAP = 1.5,
    CORNER = 0.6;
  const wallLines = walls.map((w) => wallToPolyline(w) as Ring);
  const wallSegs: Array<{ a: number[]; b: number[]; wi: number }> = [];
  const endPts: Array<{ x: number; y: number; wi: number }> = [];
  wallLines.forEach((pts, wi) => {
    for (let i = 0; i < pts.length - 1; i++)
      wallSegs.push({
        a: [pts[i][0], pts[i][1]],
        b: [pts[i + 1][0], pts[i + 1][1]],
        wi,
      });
    endPts.push({ x: pts[0][0], y: pts[0][1], wi });
    endPts.push({ x: pts[pts.length - 1][0], y: pts[pts.length - 1][1], wi });
  });
  const footSegs: number[][] = [];
  for (const p of polys) {
    const ring = p.ring as Ring | undefined;
    if (!ring) continue;
    const N = ring.length;
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      if (ring[i][0] === ring[j][0] && ring[i][1] === ring[j][1]) continue;
      footSegs.push([ring[i][0], ring[i][1], ring[j][0], ring[j][1]]);
    }
  }
  const rayHitSeg = (
    px: number,
    py: number,
    dx: number,
    dy: number,
    ax: number,
    ay: number,
    bx: number,
    by: number
  ): number | null => {
    const ex = bx - ax,
      ey = by - ay;
    const denom = dx * ey - dy * ex;
    if (Math.abs(denom) < 1e-9) return null;
    const qx = ax - px,
      qy = ay - py;
    const t = (qx * ey - qy * ex) / denom;
    const u = (qx * dy - qy * dx) / denom;
    if (t <= 0) return null;
    if (u < -1e-6 || u > 1 + 1e-6) return null;
    return t;
  };
  const snapEnd = (
    px: number,
    py: number,
    ox: number,
    oy: number,
    selfWi: number
  ): number[] => {
    let dx = px - ox,
      dy = py - oy;
    const dl = Math.hypot(dx, dy) || 1;
    dx /= dl;
    dy /= dl;
    let best: number[] | null = null,
      bd = Infinity;
    for (const ep of endPts) {
      if (ep.wi === selfWi) continue;
      const d = Math.hypot(ep.x - px, ep.y - py);
      if (d > 0.02 && d <= CORNER && d < bd) {
        bd = d;
        best = [ep.x, ep.y];
      }
    }
    for (const ws of wallSegs) {
      if (ws.wi === selfWi) continue;
      const t = rayHitSeg(px, py, dx, dy, ws.a[0], ws.a[1], ws.b[0], ws.b[1]);
      if (t != null && t > 0.02 && t <= GAP && t < bd) {
        bd = t;
        best = [px + dx * t, py + dy * t];
      }
    }
    for (const s of footSegs) {
      const t = rayHitSeg(px, py, dx, dy, s[0], s[1], s[2], s[3]);
      if (t != null && t > 0.02 && t <= GAP && t < bd) {
        bd = t;
        best = [px + dx * t, py + dy * t];
      }
    }
    return best || [px, py];
  };
  wallLines.forEach((pts, wi) => {
    if (pts.length < 2) return;
    const last = pts.length - 1;
    const s = snapEnd(pts[0][0], pts[0][1], pts[1][0], pts[1][1], wi);
    pts[0][0] = s[0];
    pts[0][1] = s[1];
    const e = snapEnd(
      pts[last][0],
      pts[last][1],
      pts[last - 1][0],
      pts[last - 1][1],
      wi
    );
    pts[last][0] = e[0];
    pts[last][1] = e[1];
  });
  for (const pts of wallLines) {
    for (let i = 0; i < pts.length - 1; i++) {
      for (const piece of clipSegToPolys(
        pts[i][0],
        pts[i][1],
        pts[i + 1][0],
        pts[i + 1][1],
        polys
      ))
        raw.push(piece as number[]);
    }
  }
  if (!raw.length) return [];

  // 2) split every segment at its crossings
  const segs: number[][] = [];
  for (let i = 0; i < raw.length; i++) {
    const ax = raw[i][0],
      ay = raw[i][1],
      bx = raw[i][2],
      by = raw[i][3];
    const ts = [0, 1];
    for (let k = 0; k < raw.length; k++) {
      if (k === i) continue;
      const t = segIntersectT(
        ax,
        ay,
        bx,
        by,
        raw[k][0],
        raw[k][1],
        raw[k][2],
        raw[k][3]
      );
      if (t != null && t > 1e-6 && t < 1 - 1e-6) ts.push(t);
    }
    ts.sort((p, q) => p - q);
    for (let s = 0; s < ts.length - 1; s++) {
      const t0 = ts[s],
        t1 = ts[s + 1];
      if (t1 - t0 < 1e-6) continue;
      segs.push([
        ax + (bx - ax) * t0,
        ay + (by - ay) * t0,
        ax + (bx - ax) * t1,
        ay + (by - ay) * t1,
      ]);
    }
  }

  // 3) shared vertices + unique undirected edges
  const verts: Array<{ x: number; y: number }> = [];
  const TOL = 0.02;
  const vid = (x: number, y: number): number => {
    for (let i = 0; i < verts.length; i++) {
      if (Math.abs(verts[i].x - x) < TOL && Math.abs(verts[i].y - y) < TOL)
        return i;
    }
    verts.push({ x, y });
    return verts.length - 1;
  };
  const edgeSet = new Set<string>();
  const edges: number[][] = [];
  for (const sgm of segs) {
    const a = vid(sgm[0], sgm[1]),
      b = vid(sgm[2], sgm[3]);
    if (a === b) continue;
    const key = a < b ? a + '_' + b : b + '_' + a;
    if (edgeSet.has(key)) continue;
    edgeSet.add(key);
    edges.push([a, b]);
  }
  if (!edges.length) return [];

  // 4) half-edges (twins 2k/2k+1) + per-vertex CCW order
  const he: Array<{ from: number; to: number; ang: number }> = [];
  for (const e of edges) {
    const a = e[0],
      b = e[1];
    he.push({
      from: a,
      to: b,
      ang: Math.atan2(verts[b].y - verts[a].y, verts[b].x - verts[a].x),
    });
    he.push({
      from: b,
      to: a,
      ang: Math.atan2(verts[a].y - verts[b].y, verts[a].x - verts[b].x),
    });
  }
  const outg: number[][] = verts.map(() => []);
  he.forEach((h, idx) => outg[h.from].push(idx));
  for (const arr of outg) arr.sort((i, j) => he[i].ang - he[j].ang);
  const posIn = new Array(he.length);
  for (const arr of outg)
    arr.forEach((idx, pos) => {
      posIn[idx] = pos;
    });
  const twin = (i: number) => (i % 2 === 0 ? i + 1 : i - 1);

  // 5) trace faces (bounded CCW positive, single outer CW negative)
  const seen = new Array(he.length).fill(false);
  const faces: Ring[] = [];
  for (let start = 0; start < he.length; start++) {
    if (seen[start]) continue;
    const ring: Ring = [];
    let cur = start,
      guard = 0;
    do {
      seen[cur] = true;
      ring.push([verts[he[cur].from].x, verts[he[cur].from].y]);
      const v = he[cur].to;
      const arr = outg[v];
      const pos = posIn[twin(cur)];
      cur = arr[(pos - 1 + arr.length) % arr.length];
      if (++guard > 200000) break;
    } while (cur !== start);
    if (ring.length >= 3) faces.push(ring);
  }

  // 6) keep simple bounded faces; drop slivers + wrapper faces
  const cells: Ring[] = [];
  for (const ring of faces) {
    const A = signedArea(ring);
    if (A < 0.25) continue;
    if (!ringIsSimple(ring)) continue;
    cells.push(ring);
  }
  if (cells.length > 1) {
    const reps = cells.map((r) => interiorPoint(r));
    const areas = cells.map((r) => signedArea(r));
    const keep: Ring[] = [];
    for (let i = 0; i < cells.length; i++) {
      let wrapper = false;
      for (let j = 0; j < cells.length; j++) {
        if (i === j) continue;
        if (
          areas[j] < areas[i] - 0.05 &&
          pointInRing(reps[j][0], reps[j][1], cells[i])
        ) {
          wrapper = true;
          break;
        }
      }
      if (!wrapper) keep.push(cells[i]);
    }
    return keep;
  }
  return cells;
}

/** legacy _computeFloorCells — memoised on walls/footprint/floor signature
 *  (the cache lives in the shared state, legacy `_cellCache`). */
export function computeFloorCells(env: PlanEnv): Ring[] {
  const els = env.els();
  const walls = els.filter((e) => e && e.type === 'wall');
  const polys = env.floorPolys();
  let sig = env.gId + ':' + env.selectedFloor() + ':';
  for (const w of walls) {
    const g = w as Record<string, unknown>;
    sig +=
      g['x1'] +
      ',' +
      g['y1'] +
      ',' +
      g['x2'] +
      ',' +
      g['y2'] +
      ',' +
      (g['c1x'] || '') +
      ',' +
      (g['c1y'] || '') +
      ',' +
      (g['c2x'] || '') +
      ',' +
      (g['c2y'] || '') +
      ';';
  }
  sig += '|';
  for (const p of polys) {
    const ring = p.ring as Ring | undefined;
    if (!ring) continue;
    for (const pt of ring) sig += pt[0] + ',' + pt[1] + ';';
    sig += '/';
  }
  const cache = env.st.cellCache as PlanCanvasState['cellCache'];
  if (cache.sig === sig) return cache.cells;
  const cells = traceFloorCells(walls, polys);
  env.st.cellCache = { sig, cells };
  return cells;
}

/** legacy _cellAtPoint — smallest-area cell containing (mx,my), fresh copy. */
export function cellAtPoint(
  env: PlanEnv,
  mx: number,
  my: number
): Ring | null {
  const cells = computeFloorCells(env);
  let best: Ring | null = null,
    bestA = Infinity;
  for (const ring of cells) {
    if (pointInRing(mx, my, ring)) {
      const a = Math.abs(signedArea(ring));
      if (a < bestA) {
        bestA = a;
        best = ring;
      }
    }
  }
  return best ? best.map((p) => [p[0], p[1]]) : null;
}
