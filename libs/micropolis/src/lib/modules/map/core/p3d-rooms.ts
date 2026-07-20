// libs/micropolis/src/lib/modules/map/core/p3d-rooms.ts
// Room hatch / void pit / reveal-floor-below clipping + floor room labels —
// VERBATIM port of dash-building3d.js 11366–11644 (_p3dRoomHatch/_p3dVoidPit/
// _clipPolyToRing/_segEdgeIx/_p3dFlatFill/_clipSegToRing/_segSegT/
// _p3dRoomLabel + label cache). Pure geometry — the editor/Look-inside build
// passes floor context in explicitly (no module state).
import * as THREE from 'three';
import { WALL_HEIGHT_M, p3dBox } from './p3d-primitives';

type Ring = number[][];

export const ROOM_HATCH_DEFAULTS = { width: 0.05, gap: 0.3 };

/** 45°+rot diagonal strips clipped to the ring (real geometry, v495). */
export function p3dRoomHatch(
  ring: Ring,
  color: THREE.ColorRepresentation,
  opacity: number,
  rotDeg: number,
  hatchWidth = ROOM_HATCH_DEFAULTS.width,
  hatchGap = ROOM_HATCH_DEFAULTS.gap
): THREE.Mesh | null {
  const a = ((rotDeg || 0) * Math.PI) / 180 + Math.PI / 4;
  const dd = [Math.cos(a), Math.sin(a)];
  const n = [-Math.sin(a), Math.cos(a)];
  let omin = Infinity,
    omax = -Infinity;
  for (const p of ring) {
    const o = p[0] * n[0] + p[1] * n[1];
    if (o < omin) omin = o;
    if (o > omax) omax = o;
  }
  if (!isFinite(omin) || omax - omin < 1e-3) return null;
  const Y = 0.031,
    pos: number[] = [];
  const hw = Math.max(0.01, hatchWidth) * 0.5;
  const pushTri = (
    ax: number,
    ay: number,
    bx: number,
    by: number,
    cx: number,
    cy: number
  ) => {
    pos.push(ax, Y, -ay, bx, Y, -by, cx, Y, -cy);
  };
  for (let c = omin + hatchGap * 0.5; c < omax; c += hatchGap) {
    const xs: { t: number; px: number; py: number }[] = [];
    for (let i = 0; i < ring.length; i++) {
      const A = ring[i],
        B = ring[(i + 1) % ring.length];
      const da = A[0] * n[0] + A[1] * n[1] - c;
      const db = B[0] * n[0] + B[1] * n[1] - c;
      if ((da <= 0 && db > 0) || (da > 0 && db <= 0)) {
        const f = da / (da - db);
        const px = A[0] + f * (B[0] - A[0]),
          py = A[1] + f * (B[1] - A[1]);
        xs.push({ t: px * dd[0] + py * dd[1], px, py });
      }
    }
    xs.sort((u, v) => u.t - v.t);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const p0 = xs[i],
        p1 = xs[i + 1];
      const ox = n[0] * hw,
        oy = n[1] * hw;
      pushTri(
        p0.px - ox,
        p0.py - oy,
        p1.px - ox,
        p1.py - oy,
        p1.px + ox,
        p1.py + oy
      );
      pushTri(
        p0.px - ox,
        p0.py - oy,
        p1.px + ox,
        p1.py + oy,
        p0.px + ox,
        p0.py + oy
      );
    }
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const m = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  return new THREE.Mesh(g, m);
}

/** Dark recessed pit for a void cutout (walls + bottom fan). */
export function p3dVoidPit(
  group: THREE.Group,
  ring: Ring,
  depth: number,
  mat: THREE.Material
): void {
  const N = ring.length;
  if (N < 3) return;
  const pos: number[] = [];
  const T = (x: number, y: number, h: number) => {
    pos.push(x, h, -y);
  };
  for (let i = 0; i < N; i++) {
    const A = ring[i],
      B = ring[(i + 1) % N];
    T(A[0], A[1], 0);
    T(B[0], B[1], 0);
    T(B[0], B[1], -depth);
    T(A[0], A[1], 0);
    T(B[0], B[1], -depth);
    T(A[0], A[1], -depth);
  }
  let cx = 0,
    cy = 0;
  for (const p of ring) {
    cx += p[0];
    cy += p[1];
  }
  cx /= N;
  cy /= N;
  for (let i = 0; i < N; i++) {
    const A = ring[i],
      B = ring[(i + 1) % N];
    T(cx, cy, -depth);
    T(A[0], A[1], -depth);
    T(B[0], B[1], -depth);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  group.add(new THREE.Mesh(g, mat));
}

function segEdgeIx(
  p: number[],
  q: number[],
  A: number[],
  B: number[]
): number[] {
  const ex = B[0] - A[0],
    ey = B[1] - A[1];
  const dx = q[0] - p[0],
    dy = q[1] - p[1];
  const den = ex * dy - ey * dx;
  if (Math.abs(den) < 1e-12) return q.slice();
  const t = (ex * (A[1] - p[1]) - ey * (A[0] - p[0])) / den;
  return [p[0] + t * dx, p[1] + t * dy];
}

/** Sutherland–Hodgman clip of poly to ring (v496). */
export function clipPolyToRing(poly: Ring, clip: Ring): Ring {
  const area = (r: Ring) => {
    let a = 0;
    for (let i = 0; i < r.length; i++) {
      const p = r[i],
        q = r[(i + 1) % r.length];
      a += p[0] * q[1] - q[0] * p[1];
    }
    return a / 2;
  };
  let cl = clip.slice();
  if (area(cl) < 0) cl = cl.slice().reverse();
  let out = poly.slice();
  for (let i = 0; i < cl.length; i++) {
    const A = cl[i],
      B = cl[(i + 1) % cl.length];
    const ex = B[0] - A[0],
      ey = B[1] - A[1];
    const inside = (p: number[]) =>
      ex * (p[1] - A[1]) - ey * (p[0] - A[0]) >= -1e-9;
    const inp = out;
    out = [];
    if (!inp.length) break;
    for (let j = 0; j < inp.length; j++) {
      const cur = inp[j],
        prev = inp[(j + inp.length - 1) % inp.length];
      const curIn = inside(cur),
        prevIn = inside(prev);
      if (curIn) {
        if (!prevIn) out.push(segEdgeIx(prev, cur, A, B));
        out.push(cur);
      } else if (prevIn) {
        out.push(segEdgeIx(prev, cur, A, B));
      }
    }
  }
  return out;
}

/** Fan-triangulated flat fill at yLevel. */
export function p3dFlatFill(
  group: THREE.Group,
  ring: Ring,
  yLevel: number,
  mat: THREE.Material
): void {
  if (!ring || ring.length < 3) return;
  const pos: number[] = [];
  for (let i = 1; i + 1 < ring.length; i++) {
    const a = ring[0],
      b = ring[i],
      c = ring[i + 1];
    pos.push(a[0], yLevel, -a[1], b[0], yLevel, -b[1], c[0], yLevel, -c[1]);
  }
  if (!pos.length) return;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = true;
  group.add(m);
}

function segSegT(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx2: number,
  dy2: number
): number | null {
  const rX = bx - ax,
    rY = by - ay;
  const sX = dx2 - cx,
    sY = dy2 - cy;
  const den = rX * sY - rY * sX;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((cx - ax) * sY - (cy - ay) * sX) / den;
  const u = ((cx - ax) * rY - (cy - ay) * rX) / den;
  if (u < -1e-9 || u > 1 + 1e-9) return null;
  return t;
}

export function pointInRing(x: number, y: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0],
      yi = ring[i][1];
    const xj = ring[j][0],
      yj = ring[j][1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
      inside = !inside;
  }
  return inside;
}

/** Clip a wall segment to the inside of a ring → inside sub-segments (v496). */
export function clipSegToRing(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  ring: Ring
): number[][] {
  const dx = x2 - x1,
    dy = y2 - y1;
  const ts = [0, 1];
  for (let i = 0; i < ring.length; i++) {
    const A = ring[i],
      B = ring[(i + 1) % ring.length];
    const r = segSegT(x1, y1, x2, y2, A[0], A[1], B[0], B[1]);
    if (r != null && r > 1e-6 && r < 1 - 1e-6) ts.push(r);
  }
  ts.sort((a, b) => a - b);
  const out: number[][] = [];
  for (let i = 0; i + 1 < ts.length; i++) {
    const t0 = ts[i],
      t1 = ts[i + 1];
    if (t1 - t0 < 1e-4) continue;
    const mt = (t0 + t1) / 2;
    const mx = x1 + mt * dx,
      my = y1 + mt * dy;
    if (pointInRing(mx, my, ring)) {
      out.push([x1 + t0 * dx, y1 + t0 * dy, x1 + t1 * dx, y1 + t1 * dy]);
    }
  }
  return out;
}

/** Context the reveal-below pass needs (editor state passed explicitly). */
export interface RevealBelowCtx {
  floorPolysBelow: Array<{ ring?: Ring }>;
  floorTex: THREE.Texture | null;
  belowEls: Array<{
    type?: string;
    ring?: Ring;
    rk?: string;
    color?: string;
    opacity?: number;
    rot?: number;
    x1?: number | null;
    y1?: number;
    x2?: number;
    y2?: number;
    c1x?: number | null;
    c2x?: number | null;
  }>;
  perimWalls: Array<{
    x1?: number | null;
    y1?: number;
    x2?: number;
    y2?: number;
  }>;
  wallToPolyline: (e: unknown) => Ring;
  wallColor: string;
  wallLight: number;
  hatchWidth: number;
  hatchGap: number;
}

/** v496: reveal the floor below through a void opening, clipped to the hole. */
export function p3dRevealFloorBelow(
  group: THREE.Group,
  voidRing: Ring,
  drop: number,
  ctx: RevealBelowCtx
): boolean {
  let drewSurface = false;
  const surfMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: ctx.floorTex,
    roughness: 0.97,
    metalness: 0.0,
    envMapIntensity: 0.22,
    side: THREE.DoubleSide,
  });
  for (const poly of ctx.floorPolysBelow) {
    if (!poly.ring || poly.ring.length < 3) continue;
    const clipped = clipPolyToRing(poly.ring, voidRing);
    if (clipped.length >= 3) {
      p3dFlatFill(group, clipped, -drop, surfMat);
      drewSurface = true;
    }
  }
  if (!drewSurface) p3dFlatFill(group, voidRing, -drop, surfMat);

  for (const e of ctx.belowEls) {
    if (e.type !== 'room' || !e.ring || e.ring.length < 3) continue;
    if (e.rk === 'void') continue;
    const clipped = clipPolyToRing(e.ring, voidRing);
    if (clipped.length < 3) continue;
    const col = e.color ? new THREE.Color(e.color) : new THREE.Color(0x6f6f6f);
    const op = (e.opacity != null ? e.opacity : e.color ? 0.7 : 0.5) * 0.85;
    const hatch = p3dRoomHatch(
      clipped,
      col,
      op,
      e.rot || 0,
      ctx.hatchWidth,
      ctx.hatchGap
    );
    if (hatch) {
      hatch.position.y = -drop + 0.031;
      group.add(hatch);
    }
  }
  const lowMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(ctx.wallColor),
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: ctx.wallLight * 0.6,
    side: THREE.DoubleSide,
  });
  const drawWallSeg = (x1: number, y1: number, x2: number, y2: number) => {
    for (const seg of clipSegToRing(x1, y1, x2, y2, voidRing)) {
      const m = p3dBox(
        seg[0],
        seg[1],
        seg[2],
        seg[3],
        -drop,
        -drop + WALL_HEIGHT_M,
        lowMat
      );
      if (m) group.add(m);
    }
  };
  for (const w of ctx.perimWalls) {
    if (w.x1 != null) drawWallSeg(w.x1, w.y1!, w.x2!, w.y2!);
  }
  for (const e of ctx.belowEls) {
    if (e.type !== 'wall') continue;
    if (e.c1x != null || e.c2x != null) {
      const pts = ctx.wallToPolyline(e);
      for (let i = 0; i + 1 < pts.length; i++)
        drawWallSeg(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    } else if (e.x1 != null) {
      drawWallSeg(e.x1, e.y1!, e.x2!, e.y2!);
    }
  }
  return true;
}

/** Room name flat on the floor — one solid opaque colour (v534), cached. */
const labelCache = new Map<
  string,
  { tex: THREE.CanvasTexture; aspect: number }
>();
export function p3dRoomLabel(
  group: THREE.Group,
  name: string,
  cx: number,
  cy: number,
  gold: boolean,
  rotDeg?: number,
  colorHex?: string
): void {
  if (!name) return;
  const fill = gold ? '#FFD60A' : colorHex || '#FFFFFF';
  const key = fill + '|' + name;
  let rec = labelCache.get(key);
  if (!rec) {
    const fs = 120,
      pad = 26;
    const meas = document.createElement('canvas').getContext('2d')!;
    meas.font = '600 ' + fs + 'px "DM Sans","IBM Plex Sans Arabic",Helvetica,Arial,sans-serif';
    const tw = Math.max(40, meas.measureText(name).width);
    const c = document.createElement('canvas');
    c.width = Math.ceil(tw) + pad * 2;
    c.height = fs + pad * 2;
    const ctx = c.getContext('2d')!;
    ctx.font = '600 ' + fs + 'px "DM Sans","IBM Plex Sans Arabic",Helvetica,Arial,sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = fill;
    ctx.fillText(name, c.width / 2, c.height / 2);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    rec = { tex, aspect: c.width / c.height };
    labelCache.set(key, rec);
  }
  const H = 0.78,
    W = H * rec.aspect;
  const geo = new THREE.PlaneGeometry(W, H);
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.MeshBasicMaterial({
    map: rec.tex,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set(cx, 0.26, -cy); // v518: above the slab → no z-fight bleed
  mesh.renderOrder = 5;
  if (rotDeg) mesh.rotation.y = (rotDeg * Math.PI) / 180;
  group.add(mesh);
}
