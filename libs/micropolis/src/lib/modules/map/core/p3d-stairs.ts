// libs/micropolis/src/lib/modules/map/core/p3d-stairs.ts
// 3ds-Max-style staircase system — VERBATIM port of dash-building3d.js
// 10784–11364 (_stairParams/_railFor/_stairSideKeys/_stairCutPolys/
// _footprintMinusCuts/_unionCutRings/_p3dStraightFlight/_p3dLandingSlab/
// _p3dPrism/_p3dSlopedBeam/_p3dLandingRail/_p3dContinuousRail/_p3dStairs).
// Stair data model: { type:'stairs', kind, x1,y1,x2,y2, steps, rise, width,
// railKind, railSplit, railSides, flip } — kind straight|l|u|spiral.
import * as THREE from 'three';
import union from '@turf/union';
import difference from '@turf/difference';
import { featureCollection, polygon as turfPolygon } from '@turf/helpers';
import {
  RAIL_HEIGHT_M,
  WALL_HEIGHT_M,
  WALL_THICKNESS_M,
  p3dBox,
  p3dGlassPanel,
} from './p3d-primitives';

export const STAIR_DEFAULTS = {
  kind: 'straight',
  steps: 12,
  rise: 2.8,
  width: 1.2,
  railKind: 'rail',
} as const;

export interface StairElement {
  type?: string;
  kind?: string;
  x1?: number | null;
  y1?: number;
  x2?: number | null;
  y2?: number;
  steps?: number;
  rise?: number;
  width?: number;
  rail?: boolean;
  railKind?: string;
  railSplit?: boolean;
  railSides?: Record<string, string>;
  flip?: boolean;
  color?: string;
  opacity?: number;
}

export interface StairParams {
  kind: string;
  steps: number;
  rise: number;
  width: number;
  railKind: string;
  railSplit: boolean;
  railSides: Record<string, string>;
  flip: boolean;
}

type Mat = THREE.Material;
type Ring = number[][];

export function stairParams(e: StairElement): StairParams {
  return {
    kind: e.kind || STAIR_DEFAULTS.kind,
    steps: Math.max(2, Math.min(40, e.steps || STAIR_DEFAULTS.steps)),
    rise: Math.max(0.3, e.rise != null ? e.rise : STAIR_DEFAULTS.rise),
    width: Math.max(0.4, e.width || STAIR_DEFAULTS.width),
    railKind:
      e.railKind || (e.rail === false ? 'none' : STAIR_DEFAULTS.railKind),
    railSplit: !!e.railSplit,
    railSides: e.railSides || {},
    flip: !!e.flip,
  };
}

export function railFor(P: StairParams, sideKey: string): string {
  if (P.railSplit && P.railSides && P.railSides[sideKey])
    return P.railSides[sideKey];
  return P.railKind;
}

export function stairSideKeys(kind: string): string[] {
  if (kind === 'straight' || kind === 'spiral') return ['f1L', 'f1R'];
  return ['f1L', 'f1R', 'f2L', 'f2R'];
}

function stairRunRect(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  runLen: number,
  hw: number,
  padStart: number,
  padEnd: number
): Ring {
  const px = -dy,
    py = dx;
  const ax = ox - dx * padStart,
    ay = oy - dy * padStart;
  const bx = ox + dx * runLen + dx * padEnd,
    by = oy + dy * runLen + dy * padEnd;
  return [
    [ax - px * hw, ay - py * hw],
    [bx - px * hw, by - py * hw],
    [bx + px * hw, by + py * hw],
    [ax + px * hw, ay + py * hw],
  ];
}

/** The footprint ring(s) a stair carves out of the floor, per kind. */
export function stairCutPolys(e: StairElement): Ring[] {
  if (e.x1 == null || e.x2 == null) return [];
  const P = stairParams(e);
  let dx = e.x2 - e.x1!,
    dy = e.y2! - e.y1!;
  const L = Math.hypot(dx, dy);
  if (L < 0.1) return [];
  dx /= L;
  dy /= L;
  const px = -dy,
    py = dx;
  const hw = P.width / 2;
  const pad = 0.05;
  if (P.kind === 'straight') {
    return [stairRunRect(e.x1, e.y1!, dx, dy, L, hw, pad, pad)];
  }
  if (P.kind === 'l') {
    const half = P.width * 0.5;
    const flip = !!P.flip;
    const ttx = flip ? -px : px,
      tty = flip ? -py : py;
    const f1ex = e.x1 + dx * (L * 0.5),
      f1ey = e.y1! + dy * (L * 0.5);
    const lcx = f1ex + dx * half,
      lcy = f1ey + dy * half;
    const f2x = lcx + ttx * half,
      f2y = lcy + tty * half;
    return [
      stairRunRect(e.x1, e.y1!, dx, dy, L * 0.5, hw, pad, half),
      [
        [lcx - dx * half - px * half, lcy - dy * half - py * half],
        [lcx + dx * half - px * half, lcy + dy * half - py * half],
        [lcx + dx * half + px * half, lcy + dy * half + py * half],
        [lcx - dx * half + px * half, lcy - dy * half + py * half],
      ],
      stairRunRect(f2x, f2y, ttx, tty, L * 0.5, hw, half, pad),
    ];
  }
  if (P.kind === 'u') {
    const half = P.width * 0.5;
    const flip = !!P.flip;
    const sx2 = flip ? -px : px,
      sy2 = flip ? -py : py;
    const sep = P.width;
    const f1ex = e.x1 + dx * (L * 0.5),
      f1ey = e.y1! + dy * (L * 0.5);
    const lcx = f1ex + dx * half + sx2 * (sep * 0.5);
    const lcy = f1ey + dy * half + sy2 * (sep * 0.5);
    const ox2 = f1ex + sx2 * sep,
      oy2 = f1ey + sy2 * sep;
    return [
      stairRunRect(e.x1, e.y1!, dx, dy, L * 0.5, hw, pad, half),
      stairRunRect(ox2, oy2, -dx, -dy, L * 0.5, hw, half, pad),
      [
        [lcx - dx * half - px * P.width, lcy - dy * half - py * P.width],
        [lcx + dx * half - px * P.width, lcy + dy * half - py * P.width],
        [lcx + dx * half + px * P.width, lcy + dy * half + py * P.width],
        [lcx - dx * half + px * P.width, lcy - dy * half + py * P.width],
      ],
    ];
  }
  if (P.kind === 'spiral') {
    const R = Math.max(P.width, L * 0.5);
    const cx = e.x1 + dx * R,
      cy = e.y1! + dy * R;
    const a0 = Math.atan2(e.y1! - cy, e.x1 - cx);
    const sweep = Math.PI * 1.5;
    const tw = P.width;
    const N = Math.max(10, P.steps * 2);
    const ring: Ring = [];
    for (let i = 0; i <= N; i++) {
      const a = a0 + sweep * (i / N);
      ring.push([
        cx + Math.cos(a) * (R + tw / 2),
        cy + Math.sin(a) * (R + tw / 2),
      ]);
    }
    for (let i = N; i >= 0; i--) {
      const a = a0 + sweep * (i / N);
      ring.push([
        cx + Math.cos(a) * (R - tw / 2),
        cy + Math.sin(a) * (R - tw / 2),
      ]);
    }
    return [ring];
  }
  return [];
}

const closeRing = (r: Ring): Ring => {
  const c = r.map((p) => [p[0], p[1]]);
  if (
    c.length &&
    (c[0][0] !== c[c.length - 1][0] || c[0][1] !== c[c.length - 1][1])
  )
    c.push([c[0][0], c[0][1]]);
  return c;
};
const stripRing = (r: number[][]): Ring => {
  const c = r.map((p) => [p[0], p[1]]);
  if (
    c.length > 1 &&
    c[0][0] === c[c.length - 1][0] &&
    c[0][1] === c[c.length - 1][1]
  )
    c.pop();
  return c;
};

/** v517: subtract cut rings from a footprint ring via turf difference. */
export function footprintMinusCuts(
  footRing: Ring,
  cutRings: Ring[]
): { outer: Ring; holes: Ring[] } {
  if (!cutRings || !cutRings.length) return { outer: footRing, holes: [] };
  try {
    const foot = turfPolygon([closeRing(footRing)]);
    let cuts = turfPolygon([closeRing(cutRings[0])]);
    for (let i = 1; i < cutRings.length; i++) {
      const u = union(
        featureCollection([cuts, turfPolygon([closeRing(cutRings[i])])])
      );
      if (u) cuts = u as typeof cuts;
    }
    const diff = difference(featureCollection([foot, cuts]));
    if (!diff) return { outer: footRing, holes: cutRings };
    const g = diff.geometry;
    const poly =
      g.type === 'MultiPolygon'
        ? (g.coordinates[0] as number[][][])
        : (g.coordinates as number[][][]);
    return {
      outer: stripRing(poly[0]),
      holes: poly.slice(1).map(stripRing),
    };
  } catch {
    return { outer: footRing, holes: cutRings };
  }
}

/** v512: union overlapping cut rings into clean outer rings. */
export function unionCutRings(rings: Ring[]): Ring[] {
  if (!rings || rings.length <= 1) return rings || [];
  try {
    const feats = rings.map((r) => turfPolygon([closeRing(r)]));
    let acc = feats[0];
    for (let i = 1; i < feats.length; i++) {
      const u = union(featureCollection([acc, feats[i]]));
      if (u) acc = u as typeof acc;
    }
    const out: Ring[] = [];
    const geom = acc.geometry;
    const pushRing = (coords: number[][]) => {
      const r = stripRing(coords);
      if (r.length >= 3) out.push(r);
    };
    if (geom.type === 'Polygon')
      pushRing(geom.coordinates[0] as unknown as number[][]);
    else if (geom.type === 'MultiPolygon')
      for (const poly of geom.coordinates)
        pushRing(poly[0] as unknown as number[][]);
    return out.length ? out : rings;
  } catch {
    return rings;
  }
}

/** All floor-cut rings for a floor: void rooms pass through, stairs unioned. */
export function floorCutRings(
  els: Array<{ type?: string; rk?: string; ring?: Ring } & StairElement>
): Ring[] {
  const voidRings: Ring[] = [];
  const stairRings: Ring[] = [];
  for (const e of els) {
    if (e.type === 'room' && e.rk === 'void' && e.ring && e.ring.length >= 3) {
      let rg = e.ring;
      const a = rg[0],
        z = rg[rg.length - 1];
      if (
        rg.length > 3 &&
        Math.abs(a[0] - z[0]) < 1e-6 &&
        Math.abs(a[1] - z[1]) < 1e-6
      )
        rg = rg.slice(0, -1);
      voidRings.push(rg);
    } else if (e.type === 'stairs') {
      try {
        for (const r of stairCutPolys(e)) stairRings.push(r);
      } catch {
        /* stair cut failed — keep voids */
      }
    }
  }
  let stairsMerged = stairRings;
  try {
    if (stairRings.length > 1) stairsMerged = unionCutRings(stairRings);
  } catch {
    stairsMerged = stairRings;
  }
  return voidRings.concat(stairsMerged);
}

/** A 4-corner prism (quad footprint) from baseY to topY. */
export function p3dPrism(
  quad: Ring,
  baseY: number,
  topY: number,
  mat: Mat
): THREE.Mesh | null {
  if (topY - baseY <= 0.001) return null;
  const pos: number[] = [];
  const P = (x: number, y: number, h: number) => pos.push(x, h, -y);
  const [A, B, C, D] = quad;
  P(A[0], A[1], topY);
  P(B[0], B[1], topY);
  P(C[0], C[1], topY);
  P(A[0], A[1], topY);
  P(C[0], C[1], topY);
  P(D[0], D[1], topY);
  P(A[0], A[1], baseY);
  P(C[0], C[1], baseY);
  P(B[0], B[1], baseY);
  P(A[0], A[1], baseY);
  P(D[0], D[1], baseY);
  P(C[0], C[1], baseY);
  const edges = [
    [A, B],
    [B, C],
    [C, D],
    [D, A],
  ];
  for (const [u, v] of edges) {
    P(u[0], u[1], baseY);
    P(v[0], v[1], baseY);
    P(v[0], v[1], topY);
    P(u[0], u[1], baseY);
    P(v[0], v[1], topY);
    P(u[0], u[1], topY);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** A thin sloped beam oriented by a direction quaternion (v524). */
export function p3dSlopedBeam(
  x0: number,
  y0: number,
  baseY: number,
  x1: number,
  y1: number,
  topY: number,
  thick: number,
  depth: number,
  mat: Mat
): THREE.Mesh | null {
  const dx = x1 - x0,
    dy = y1 - y0,
    dz = topY - baseY;
  const runL = Math.hypot(dx, dy);
  const L = Math.hypot(runL, dz);
  if (L < 0.05) return null;
  const geo = new THREE.BoxGeometry(L, depth, thick);
  const m = new THREE.Mesh(geo, mat);
  m.position.set((x0 + x1) / 2, (baseY + topY) / 2, -(y0 + y1) / 2);
  const dir = new THREE.Vector3(dx, dz, -dy).normalize();
  m.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** v527/v530: ONE continuous balustrade following waypoints {x,y,y0}. */
export function p3dContinuousRail(
  group: THREE.Group,
  pts: Array<{ x: number; y: number; y0: number }>,
  mat: Mat
): void {
  if (!pts || pts.length < 2) return;
  const RAILH = RAIL_HEIGHT_M;
  const offsets = [{ off: RAILH, t: 0.06 }];
  const bars = 4;
  for (let j = 0; j < bars; j++) {
    const cz = 0.22 + (RAILH - 0.34) * (j / (bars - 1));
    offsets.push({ off: cz, t: 0.025 });
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i],
      b = pts[i + 1];
    if (Math.hypot(b.x - a.x, b.y - a.y) < 0.02) continue;
    for (const { off, t } of offsets) {
      const beam = p3dSlopedBeam(
        a.x,
        a.y,
        a.y0 + off,
        b.x,
        b.y,
        b.y0 + off,
        t,
        t,
        mat
      );
      if (beam) group.add(beam);
    }
  }
  const seen = new Set<string>();
  const addPost = (x: number, y: number, y0: number) => {
    const key = x.toFixed(2) + ',' + y.toFixed(2);
    if (seen.has(key)) return;
    seen.add(key);
    const post = p3dBox(x - 0.03, y, x + 0.03, y, y0, y0 + RAILH, mat);
    if (post) {
      post.scale.z = 0.05 / WALL_THICKNESS_M;
      group.add(post);
    }
  };
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i],
      b = pts[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.y - a.y);
    if (segLen < 0.02) {
      addPost(a.x, a.y, a.y0);
      continue;
    }
    const n = Math.max(1, Math.round(segLen / 1.0));
    for (let k = 0; k < n; k++) {
      const f = k / n;
      addPost(
        a.x + (b.x - a.x) * f,
        a.y + (b.y - a.y) * f,
        a.y0 + (b.y0 - a.y0) * f
      );
    }
  }
  const last = pts[pts.length - 1];
  addPost(last.x, last.y, last.y0);
}

function p3dLandingSlab(
  group: THREE.Group,
  cx: number,
  cy: number,
  dx: number,
  dy: number,
  px: number,
  py: number,
  lenRun: number,
  lenPerp: number,
  topY: number,
  mat: Mat
): void {
  const hr = lenRun / 2,
    hp = lenPerp / 2;
  const quad: Ring = [
    [cx - dx * hr - px * hp, cy - dy * hr - py * hp],
    [cx + dx * hr - px * hp, cy + dy * hr - py * hp],
    [cx + dx * hr + px * hp, cy + dy * hr + py * hp],
    [cx - dx * hr + px * hp, cy - dy * hr + py * hp],
  ];
  const slab = p3dPrism(quad, topY - 0.18, topY, mat);
  if (slab) group.add(slab);
}

interface FlightMats {
  mat: Mat;
  railMat: Mat;
  selMat: Mat;
  glassMat: Mat;
  frameMat: Mat;
}

function straightFlight(
  group: THREE.Group,
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  runLen: number,
  rise: number,
  steps: number,
  w: number,
  baseY: number,
  railL: string,
  railR: string,
  M: FlightMats,
  sel: boolean
): { x: number; y: number; topY: number; lastTreadY: number } {
  const px = -dy,
    py = dx;
  const tread = runLen / steps;
  const riser = rise / steps;
  const hw = w / 2;
  const useMat = sel ? M.selMat : M.mat;
  const lvl = (i: number) => baseY - riser * i;
  for (let i = 0; i < steps; i++) {
    const sCx = ox + dx * (tread * (i + 0.5));
    const sCy = oy + dy * (tread * (i + 0.5));
    const topY = lvl(i);
    const backPad = i === 0 ? 0.08 : 0; // v532: first tread overlaps the cut edge
    const a1x = sCx - dx * (tread / 2 + backPad),
      a1y = sCy - dy * (tread / 2 + backPad);
    const a2x = sCx + dx * (tread / 2),
      a2y = sCy + dy * (tread / 2);
    const slab = p3dPrism(
      [
        [a1x - px * hw, a1y - py * hw],
        [a2x - px * hw, a2y - py * hw],
        [a2x + px * hw, a2y + py * hw],
        [a1x + px * hw, a1y + py * hw],
      ],
      topY - 0.06,
      topY,
      useMat
    );
    if (slab) group.add(slab);
    const rb = p3dBox(
      a2x - px * hw,
      a2y - py * hw,
      a2x + px * hw,
      a2y + py * hw,
      lvl(i + 1),
      topY - 0.06,
      useMat
    );
    if (rb) {
      rb.scale.z = 0.18;
      group.add(rb);
    }
  }
  const botY = baseY - rise;
  {
    const RH = WALL_HEIGHT_M; // v518: solid/glass side rails rise to wall height
    const ex = ox + dx * runLen,
      ey = oy + dy * runLen;
    for (const sgn of [-1, 1]) {
      const railKind = sgn < 0 ? railL : railR;
      if (!railKind || railKind === 'none') continue;
      const sx = px * hw * sgn,
        sy = py * hw * sgn;
      const sX = ox + sx,
        sY = oy + sy;
      const eX = ex + sx,
        eY = ey + sy;
      if (railKind === 'glass') {
        p3dGlassPanel(
          group,
          sX,
          sY,
          eX,
          eY,
          baseY,
          baseY + RH,
          M.glassMat,
          sel ? M.selMat : M.frameMat
        );
      } else if (railKind === 'solid') {
        const b = p3dBox(sX, sY, eX, eY, baseY, baseY + RH, useMat);
        if (b) {
          b.scale.z = 0.5;
          group.add(b);
        }
      } else {
        p3dContinuousRail(
          group,
          [
            { x: sX, y: sY, y0: baseY },
            { x: eX, y: eY, y0: botY },
          ],
          sel ? M.selMat : M.railMat
        );
      }
    }
  }
  return {
    x: ox + dx * runLen,
    y: oy + dy * runLen,
    topY: botY,
    lastTreadY: baseY - (rise / steps) * (steps - 1),
  };
}

/** Build a full staircase for a stair element (all four kinds, v505–v532). */
export function p3dStairs(
  group: THREE.Group,
  e: StairElement,
  matIn: Mat,
  railMat: Mat,
  selMat: Mat,
  sel: boolean,
  glassMat: Mat,
  frameMat: Mat,
  floorColorHex: string
): void {
  if (e.x1 == null || e.x2 == null) return;
  const P = stairParams(e);
  let mat = matIn;
  if (!sel) {
    const col = e.color || floorColorHex || '#8D8D8D';
    const op = e.opacity != null ? e.opacity : 1;
    mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(col),
      roughness: 0.9,
      metalness: 0.0,
      envMapIntensity: 0.6,
      side: THREE.DoubleSide,
      transparent: op < 1,
      opacity: op,
    });
  }
  let dx = e.x2 - e.x1!,
    dy = e.y2! - e.y1!;
  const runLen = Math.hypot(dx, dy);
  if (runLen < 0.1) return;
  dx /= runLen;
  dy /= runLen;
  const px = -dy,
    py = dx;
  const baseY = 0;
  const M: FlightMats = { mat, railMat, selMat, glassMat, frameMat };
  const r1L = railFor(P, 'f1L'),
    r1R = railFor(P, 'f1R');
  if (P.kind === 'straight') {
    straightFlight(
      group,
      e.x1,
      e.y1!,
      dx,
      dy,
      runLen,
      P.rise,
      P.steps,
      P.width,
      baseY,
      r1L,
      r1R,
      M,
      sel
    );
  } else if (P.kind === 'l') {
    const h1 = Math.ceil(P.steps / 2),
      h2 = P.steps - h1;
    const r1 = (P.rise * h1) / P.steps,
      r2 = P.rise - r1;
    const tx = P.flip ? -px : px,
      ty = P.flip ? -py : py;
    const half = P.width * 0.5;
    const top = straightFlight(
      group,
      e.x1,
      e.y1!,
      dx,
      dy,
      runLen * 0.5,
      r1,
      h1,
      P.width,
      baseY,
      'none',
      'none',
      M,
      sel
    );
    const landY = top.lastTreadY;
    const lcx = top.x + dx * half,
      lcy = top.y + dy * half;
    p3dLandingSlab(
      group,
      lcx,
      lcy,
      dx,
      dy,
      px,
      py,
      P.width,
      P.width,
      landY,
      sel ? selMat : mat
    );
    const f2x = lcx + tx * half,
      f2y = lcy + ty * half;
    straightFlight(
      group,
      f2x,
      f2y,
      tx,
      ty,
      runLen * 0.5,
      r2,
      h2,
      P.width,
      landY,
      'none',
      'none',
      M,
      sel
    );
    const railMatL = sel ? selMat : railMat;
    const p2x = -ty,
      p2y = tx;
    const L = landY;
    const turnSgn = P.flip ? -1 : 1;
    if (r1R && r1R !== 'none') {
      const s = -turnSgn;
      const a0 = {
        x: e.x1 + px * half * s,
        y: e.y1! + py * half * s,
        y0: baseY,
      };
      const a1 = { x: top.x + px * half * s, y: top.y + py * half * s, y0: L };
      const c = {
        x: lcx + dx * half + px * half * s,
        y: lcy + dy * half + py * half * s,
        y0: L,
      };
      const b0 = { x: f2x + p2x * half * s, y: f2y + p2y * half * s, y0: L };
      const b1 = {
        x: f2x + tx * (runLen * 0.5) + p2x * half * s,
        y: f2y + ty * (runLen * 0.5) + p2y * half * s,
        y0: L - r2,
      };
      p3dContinuousRail(group, [a0, a1, c, b0, b1], railMatL);
    }
    if (r1L && r1L !== 'none') {
      const s = turnSgn;
      const a0 = {
        x: e.x1 + px * half * s,
        y: e.y1! + py * half * s,
        y0: baseY,
      };
      const a1 = { x: top.x + px * half * s, y: top.y + py * half * s, y0: L };
      const b0 = { x: f2x + p2x * half * s, y: f2y + p2y * half * s, y0: L };
      const b1 = {
        x: f2x + tx * (runLen * 0.5) + p2x * half * s,
        y: f2y + ty * (runLen * 0.5) + p2y * half * s,
        y0: L - r2,
      };
      p3dContinuousRail(group, [a0, a1, b0, b1], railMatL);
    }
  } else if (P.kind === 'u') {
    const h1 = Math.ceil(P.steps / 2),
      h2 = P.steps - h1;
    const r1 = (P.rise * h1) / P.steps,
      r2 = P.rise - r1;
    const sx2 = P.flip ? -px : px,
      sy2 = P.flip ? -py : py;
    const sep = P.width;
    const half = P.width * 0.5;
    const top = straightFlight(
      group,
      e.x1,
      e.y1!,
      dx,
      dy,
      runLen * 0.5,
      r1,
      h1,
      P.width,
      baseY,
      'none',
      'none',
      M,
      sel
    );
    const landY = top.lastTreadY;
    const lcx = top.x + dx * half + sx2 * (sep * 0.5);
    const lcy = top.y + dy * half + sy2 * (sep * 0.5);
    p3dLandingSlab(
      group,
      lcx,
      lcy,
      dx,
      dy,
      px,
      py,
      P.width,
      P.width * 2,
      landY,
      sel ? selMat : mat
    );
    const ox2 = top.x + sx2 * sep,
      oy2 = top.y + sy2 * sep;
    straightFlight(
      group,
      ox2,
      oy2,
      -dx,
      -dy,
      runLen * 0.5,
      r2,
      h2,
      P.width,
      landY,
      'none',
      'none',
      M,
      sel
    );
    const railMatU = sel ? selMat : railMat;
    const sgnTurn = P.flip ? -1 : 1;
    const L = landY;
    if (r1R && r1R !== 'none') {
      const s = -sgnTurn;
      const a0 = {
        x: e.x1 + px * half * s,
        y: e.y1! + py * half * s,
        y0: baseY,
      };
      const a1 = { x: top.x + px * half * s, y: top.y + py * half * s, y0: L };
      const c0 = {
        x: top.x + dx * P.width + px * half * s,
        y: top.y + dy * P.width + py * half * s,
        y0: L,
      };
      const c1 = {
        x: ox2 + dx * P.width + px * half * sgnTurn,
        y: oy2 + dy * P.width + py * half * sgnTurn,
        y0: L,
      };
      const c2 = {
        x: ox2 + px * half * sgnTurn,
        y: oy2 + py * half * sgnTurn,
        y0: L,
      };
      const b1 = {
        x: ox2 - dx * (runLen * 0.5) + px * half * sgnTurn,
        y: oy2 - dy * (runLen * 0.5) + py * half * sgnTurn,
        y0: L - r2,
      };
      p3dContinuousRail(group, [a0, a1, c0, c1, c2, b1], railMatU);
    }
    if (r1L && r1L !== 'none') {
      const s = sgnTurn;
      const a0 = {
        x: e.x1 + px * half * s,
        y: e.y1! + py * half * s,
        y0: baseY,
      };
      const a1 = { x: top.x + px * half * s, y: top.y + py * half * s, y0: L };
      p3dContinuousRail(group, [a0, a1], railMatU);
      const b0 = {
        x: ox2 + px * half * -sgnTurn,
        y: oy2 + py * half * -sgnTurn,
        y0: L,
      };
      const b1 = {
        x: ox2 - dx * (runLen * 0.5) + px * half * -sgnTurn,
        y: oy2 - dy * (runLen * 0.5) + py * half * -sgnTurn,
        y0: L - r2,
      };
      p3dContinuousRail(group, [b0, b1], railMatU);
    }
  } else if (P.kind === 'spiral') {
    const R = Math.max(P.width, runLen * 0.5);
    const cx = e.x1 + dx * R,
      cy = e.y1! + dy * R;
    const a0 = Math.atan2(e.y1! - cy, e.x1 - cx);
    const sweep = Math.PI * 1.5;
    const riser = P.rise / P.steps;
    const tw = P.width;
    for (let i = 0; i < P.steps; i++) {
      const aa = a0 + sweep * (i / P.steps);
      const ab = a0 + sweep * ((i + 1) / P.steps);
      const topY = baseY - riser * (i + 1);
      const quad: Ring = [
        [cx + Math.cos(aa) * (R - tw / 2), cy + Math.sin(aa) * (R - tw / 2)],
        [cx + Math.cos(aa) * (R + tw / 2), cy + Math.sin(aa) * (R + tw / 2)],
        [cx + Math.cos(ab) * (R + tw / 2), cy + Math.sin(ab) * (R + tw / 2)],
        [cx + Math.cos(ab) * (R - tw / 2), cy + Math.sin(ab) * (R - tw / 2)],
      ];
      const slab = p3dPrism(quad, topY - 0.06, topY, sel ? selMat : mat);
      if (slab) group.add(slab);
    }
    const pole = p3dBox(
      cx - 0.08,
      cy,
      cx + 0.08,
      cy,
      baseY - P.rise,
      baseY,
      railMat
    );
    if (pole) {
      pole.scale.z = 0.5;
      group.add(pole);
    }
  }
}
