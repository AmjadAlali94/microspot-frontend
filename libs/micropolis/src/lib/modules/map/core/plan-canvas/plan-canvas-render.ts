// libs/micropolis/src/lib/modules/map/core/plan-canvas/plan-canvas-render.ts
// RENDER + PROJECTION pipeline of the 2.5D plan-canvas editor — checkpoint 3b.
// Near-verbatim port of dash-building3d.js 3546–3754 (canvas size / zoom /
// projection / badge pos), 3756–4569 (renderPlan master repaint), 4754–4791
// (grid + footprint ring), 4911–5006 (endpoint map / miter / iso depth),
// 5038–5430 (wall material + faces + stadium + wall box), 5434–5724
// (drawElement + furniture), 5772–5871 (wall clip/split/subdivide),
// 6319–6367 (room colour + interior point), 3304–3477 (mini footprint).
// Legacy module globals live on PlanCanvasState; data access goes through
// PlanEnv. Where legacy checked _p3dMode this port treats it as false
// (3b is pure 2.5D; true-3D integrates later).
import { PlanElement } from '../../../camera-wizard/core/models/camera.model';
import {
  FloorPoly,
  pointInRing,
  segIntersectT,
  signedArea,
  subtractDoorsFromWall,
  wallLength,
  buildPerimeterWallsFor,
} from '../plan-geometry';
import { PlanEl } from '../p3d-build';
import {
  PlanEnv,
  PlanCanvasState,
  WALL_HEIGHT_2D_M,
  WALL_THICKNESS_2D_M,
  SHADOW_OFS_X,
  SHADOW_OFS_Y,
} from './plan-canvas-state';

/* Loose element view — legacy reads fields PlanEl doesn't declare. */
type El = PlanEl & {
  radius?: number;
  _perimeter?: boolean;
  _capStart?: boolean;
  _capEnd?: boolean;
  [k: string]: unknown;
};
const asEls = (arr: PlanElement[]): El[] => arr as unknown as El[];

interface Pt {
  x: number;
  y: number;
}

const PLACEHOLDER_FOOTPRINT_M = 18;

// v495: wall material from the user-supplied slider spec.
//   HUE 215°  SAT 23%  SHADE 17%  EDGES 0%  ROUNDNESS 25%  TOP BEVEL 20%
const WALL_HUE_DEG = 215;
const WALL_SAT_PCT = 23;
const WALL_TOP_L_PCT = 50;
const WALL_BEV_L_PCT = 68; // top bevel rim (lighter)
const WALL_SIDE_L_PCT = 32; // side faces (darker)
// v495: directional side shading — sun is the OPPOSITE of the shadow throw.
const WALL_SIDE_L_LIT = 40;
const WALL_SIDE_L_DARK = 28;
const WALL_SHADE_ALPHA = 0.17;
const WALL_TOP_BEVEL_PCT = 0.2;
const WALL_CAP_SEGMENTS = 10;

// Camera glyph — authored in a 20-unit viewBox (legacy CAM_GLYPH_PATH_2D).
const CAM_GLYPH_PATH_2D =
  'M4.30907 9.30843L5.26711 5.40065C5.27666 5.36152 5.29391 5.32464 5.31786 5.29213C5.34182 5.25961 5.37202 5.2321 5.40672 5.21116C5.44143 5.19022 5.47997 5.17628 5.52012 5.17011C5.56028 5.16395 5.60127 5.16569 5.64074 5.17525L13.226 7.0022C13.2655 7.01166 13.3027 7.02875 13.3356 7.05248C13.3684 7.07621 13.3962 7.10613 13.4173 7.14051C13.4384 7.17489 13.4525 7.21306 13.4587 7.25285C13.4649 7.29263 13.4632 7.33323 13.4535 7.37234L13.2787 8.08414L14.3637 8.34513L15.1181 7.9489C15.2005 7.903 15.2947 7.88226 15.3889 7.88927C15.4831 7.89628 15.5731 7.93074 15.6476 7.98831C15.7221 8.04588 15.7778 8.12399 15.8076 8.21281C15.8374 8.30163 15.84 8.3972 15.8151 8.48749L15.1086 11.3584C15.0886 11.4499 15.0417 11.5336 14.9739 11.5988C14.906 11.6639 14.8202 11.7078 14.7273 11.7248C14.6343 11.7418 14.5384 11.7312 14.4515 11.6943C14.3647 11.6574 14.2908 11.5958 14.2391 11.5174L13.7601 10.8222L12.6751 10.5612L12.5003 11.273C12.4907 11.3121 12.4735 11.349 12.4495 11.3815C12.4256 11.414 12.3954 11.4416 12.3607 11.4625C12.326 11.4834 12.2874 11.4974 12.2473 11.5035C12.2071 11.5097 12.1661 11.508 12.1267 11.4984L8.98669 10.7415L7.91848 10.4829L4.5366 9.6762C4.45735 9.65707 4.38896 9.60766 4.34633 9.53877C4.30371 9.46987 4.29031 9.38708 4.30907 9.30843ZM6.11258 6.447C6.1769 6.4639 6.24485 6.46145 6.30777 6.43997C6.3707 6.4185 6.42574 6.37895 6.4659 6.32639C6.50607 6.27382 6.52953 6.2106 6.53331 6.14477C6.53708 6.07895 6.521 6.01351 6.48711 5.95677C6.45322 5.90003 6.40305 5.85456 6.34299 5.82616C6.28294 5.79775 6.2157 5.7877 6.14986 5.79727C6.08401 5.80684 6.02253 5.8356 5.97324 5.8799C5.92395 5.9242 5.88908 5.98202 5.87307 6.04602C5.8519 6.13062 5.86515 6.22007 5.90996 6.29508C5.95476 6.37009 6.02753 6.42465 6.11258 6.447ZM4.16537 12.3146V14.3005C4.16537 14.3534 4.18656 14.4041 4.22429 14.4415C4.26202 14.4788 4.3132 14.4998 4.36655 14.4998C4.55755 14.5004 4.74591 14.4556 4.9159 14.3694C5.08589 14.2831 5.23259 14.1578 5.34375 14.0039H8.45738C8.53932 14.0039 8.61791 13.9717 8.67585 13.9143C8.73379 13.8569 8.76634 13.779 8.76634 13.6979V11.0191L7.69813 10.7605V12.6183H5.33178C5.2947 12.5643 5.25303 12.5135 5.20723 12.4665C5.09573 12.3556 4.9632 12.2678 4.81727 12.2079C4.67135 12.1481 4.51491 12.1174 4.35697 12.1177C4.3057 12.1201 4.25731 12.1418 4.22169 12.1784C4.18607 12.2151 4.16592 12.2638 4.16537 12.3146Z';
let _camGlyphP2D: Path2D | null | undefined; // lazy — Path2D needs a browser
function camGlyph(): Path2D | null {
  if (_camGlyphP2D === undefined) {
    try {
      _camGlyphP2D =
        typeof Path2D !== 'undefined' ? new Path2D(CAM_GLYPH_PATH_2D) : null;
    } catch {
      _camGlyphP2D = null;
    }
  }
  return _camGlyphP2D ?? null;
}

/* ── projection ──────────────────────────────────────────────────────── */

// Generic projection (mx, my, mz) → canvas. mz = height in metres.
// At tilt = 0 the formulas collapse to the top-down projection.
export function project(env: PlanEnv, mx: number, my: number, mz?: number): Pt {
  const st = env.st;
  mz = mz || 0;
  let x = mx,
    y = my;
  if (st.viewRotation !== 0) {
    const c = Math.cos(st.viewRotation),
      s = Math.sin(st.viewRotation);
    const nx = x * c - y * s;
    const ny = x * s + y * c;
    x = nx;
    y = ny;
  }
  const cosT = Math.cos(st.viewTilt);
  const sinT = Math.sin(st.viewTilt);
  const sx = x;
  const sy = y * cosT + mz * sinT;
  return {
    x: st.planOriginX + sx * st.planScale,
    y: st.planOriginY - sy * st.planScale,
  };
}

export function modelToCanvas(env: PlanEnv, mx: number, my: number): Pt {
  return project(env, mx, my, 0);
}

export function canvasToModel(env: PlanEnv, cxArg: number, cyArg: number): Pt {
  const st = env.st;
  // Inverse of project() at z = 0. Undo canvas offset, then tilt, then yaw.
  const sx = (cxArg - st.planOriginX) / st.planScale;
  const sy = -(cyArg - st.planOriginY) / st.planScale; // Y flipped on canvas
  let x = sx;
  let y = sy / Math.cos(st.viewTilt); // inverse tilt at z = 0
  if (st.viewRotation !== 0) {
    const c = Math.cos(-st.viewRotation),
      s = Math.sin(-st.viewRotation);
    const nx = x * c - y * s;
    const ny = x * s + y * c;
    x = nx;
    y = ny;
  }
  return { x, y };
}

// v697: screen position of a camera's floating badge. 2D branch only in 3b1
// (the true-3D WebGL projection branch integrates later with p3d).
export function badgeScreenPos(env: PlanEnv, el: PlanElement): Pt {
  const e = el as unknown as El;
  const mountH = WALL_HEIGHT_2D_M + 0.5;
  try {
    return project(env, e.x as number, e.y as number, mountH);
  } catch {
    return modelToCanvas(env, e.x as number, e.y as number);
  }
}

/* ── canvas size / zoom ──────────────────────────────────────────────── */

// Every polygon of the building (all floors) — legacy `_localPolygons`.
// PlanEnv only exposes per-floor bands, so union the bands (each polygon
// intersects at least one floor band by construction).
function allBuildingPolys(env: PlanEnv): FloorPoly[] {
  const seen = new Set<FloorPoly>();
  const out: FloorPoly[] = [];
  const n = Math.max(env.floorCount(), 1);
  for (let fl = 1; fl <= n; fl++) {
    for (const p of env.floorPolys(fl)) {
      if (!seen.has(p)) {
        seen.add(p);
        out.push(p);
      }
    }
  }
  return out;
}

export function setPlanCanvasSize(env: PlanEnv): void {
  const st = env.st;
  const canvas = env.canvas;
  if (!canvas) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  if (w === 0 || h === 0) return;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  env.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  // Fit footprint into canvas with padding.
  const PAD = 40;
  let minX = -PLACEHOLDER_FOOTPRINT_M,
    maxX = PLACEHOLDER_FOOTPRINT_M;
  let minY = -PLACEHOLDER_FOOTPRINT_M,
    maxY = PLACEHOLDER_FOOTPRINT_M;
  const polys = allBuildingPolys(env);
  if (polys.length) {
    minX = Infinity;
    minY = Infinity;
    maxX = -Infinity;
    maxY = -Infinity;
    for (const p of polys) {
      for (const pt of p.ring || []) {
        if (pt[0] < minX) minX = pt[0];
        if (pt[0] > maxX) maxX = pt[0];
        if (pt[1] < minY) minY = pt[1];
        if (pt[1] > maxY) maxY = pt[1];
      }
    }
  }
  const spanX = Math.max(maxX - minX, 4);
  const spanY = Math.max(maxY - minY, 4);
  st.planFitScale = Math.min((w - PAD * 2) / spanX, (h - PAD * 2) / spanY);
  st.planFitOriginX = (w - (minX + maxX) * st.planFitScale) / 2;
  st.planFitOriginY = (h + (minY + maxY) * st.planFitScale) / 2;
  // First call → snap to fit. Subsequent calls (resize) keep zoom-in ratio.
  if (st.planScale === 1 || st.planScale === st.planFitScale) {
    st.planScale = st.planFitScale;
    st.planOriginX = st.planFitOriginX;
    st.planOriginY = st.planFitOriginY;
  } else {
    // On window resize: keep the zoom ratio but re-anchor toward fit center.
    const ratio = st.planScale / (st.planFitScale || 1);
    st.planScale = st.planFitScale * ratio;
    st.planOriginX = st.planFitOriginX;
    st.planOriginY = st.planFitOriginY;
  }
}

// Current zoom as percent of the fit scale (legacy readout pill value).
// TODO-3b2: legacy wrote this into #bld3d-zoom-readout — the component
// binds this value instead (no DOM lookups here).
export function zoomPercent(env: PlanEnv): number | null {
  const st = env.st;
  if (!st.planFitScale) return null;
  return Math.round((st.planScale / st.planFitScale) * 100);
}

// Zoom anchored to a canvas-pixel point (cx, cy). v495: anchor by the
// canvas-space (sx, sy) — scale-invariant under any tilt/yaw combination.
export function zoomAt(
  env: PlanEnv,
  cx: number,
  cy: number,
  factor: number
): void {
  const st = env.st;
  const sx = (cx - st.planOriginX) / st.planScale;
  const sy = -(cy - st.planOriginY) / st.planScale;
  const newScale = st.planScale * factor;
  const clamped = Math.max(
    st.planFitScale * 0.25,
    Math.min(st.planFitScale * 30, newScale)
  );
  const atMin = Math.abs(clamped - st.planFitScale * 0.25) < 1e-6;
  if (clamped === st.planScale) {
    if (
      atMin &&
      (st.planOriginX !== st.planFitOriginX ||
        st.planOriginY !== st.planFitOriginY)
    ) {
      st.planOriginX = st.planFitOriginX;
      st.planOriginY = st.planFitOriginY;
      renderPlan(env);
    }
    return;
  }
  st.planScale = clamped;
  if (atMin) {
    st.planOriginX = st.planFitOriginX;
    st.planOriginY = st.planFitOriginY;
  } else {
    st.planOriginX = cx - sx * st.planScale;
    st.planOriginY = cy + sy * st.planScale;
  }
  renderPlan(env);
}

// Centre-anchored zoom for keyboard shortcuts (+, -).
export function zoomCenter(env: PlanEnv, factor: number): void {
  if (!env.canvas) return;
  zoomAt(env, env.canvas.clientWidth / 2, env.canvas.clientHeight / 2, factor);
}

export function fitPlan(env: PlanEnv): void {
  const st = env.st;
  st.planScale = st.planFitScale;
  st.planOriginX = st.planFitOriginX;
  st.planOriginY = st.planFitOriginY;
  renderPlan(env);
}

// v495: set zoom to an explicit percent of the fit scale, centred.
export function setZoomPercent(env: PlanEnv, pct: number): void {
  const st = env.st;
  if (!st.planFitScale) return;
  const target = st.planFitScale * (pct / 100);
  const clamped = Math.max(
    st.planFitScale * 0.25,
    Math.min(st.planFitScale * 30, target)
  );
  st.planScale = clamped;
  st.planOriginX = st.planFitOriginX;
  st.planOriginY = st.planFitOriginY;
  renderPlan(env);
}

/* ── grid + footprint ring ───────────────────────────────────────────── */

function drawPlanGrid(
  env: PlanEnv,
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number
): void {
  const st = env.st;
  ctx.strokeStyle = 'rgba(255,255,255,0.04)';
  ctx.lineWidth = 1;
  const step = st.planScale;
  if (step < 4) return;
  const ox = ((st.planOriginX % step) + step) % step;
  const oy = ((st.planOriginY % step) + step) % step;
  ctx.beginPath();
  for (let x = ox; x < w; x += step) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
  }
  for (let y = oy; y < h; y += step) {
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
  }
  ctx.stroke();
}

export function drawFootprintRing(
  env: PlanEnv,
  ctx: CanvasRenderingContext2D,
  ring: number[][],
  inFloor: boolean
): void {
  if (ring.length < 3) return;
  ctx.beginPath();
  const a = modelToCanvas(env, ring[0][0], ring[0][1]);
  ctx.moveTo(a.x, a.y);
  for (let i = 1; i < ring.length; i++) {
    const p = modelToCanvas(env, ring[i][0], ring[i][1]);
    ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  if (inFloor) {
    ctx.fillStyle = 'rgba(239,192,68,0.08)';
    ctx.strokeStyle = 'rgba(239,192,68,0.85)';
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.setLineDash([]);
  } else {
    ctx.fillStyle = 'rgba(74,144,226,0.03)';
    ctx.strokeStyle = 'rgba(74,144,226,0.35)';
    ctx.lineWidth = 1;
    ctx.fill();
    ctx.setLineDash([4, 4]);
  }
  ctx.stroke();
  ctx.setLineDash([]);
}

/* ── wall endpoint map / miter / iso depth (4911–5006) ───────────────── */

type EndpointMap = NonNullable<PlanCanvasState['wallEndpointMap']>;

export function buildWallEndpointMap(els: El[]): EndpointMap {
  const map: EndpointMap = new Map();
  const key = (x: number, y: number) =>
    Math.round(x * 1000) + '_' + Math.round(y * 1000);
  for (let i = 0; i < els.length; i++) {
    const el = els[i];
    if (el.type !== 'wall') continue;
    const kA = key(el.x1 as number, el.y1 as number),
      kB = key(el.x2 as number, el.y2 as number);
    if (!map.has(kA)) map.set(kA, []);
    if (!map.has(kB)) map.set(kB, []);
    map.get(kA)?.push({ idx: i, end: 'A' });
    map.get(kB)?.push({ idx: i, end: 'B' });
  }
  return map;
}

// Single neighbouring wall at this endpoint or null (pure L corners only).
// Kept for parity with the legacy miter helpers (unused by the current
// stadium-cap wall renderer, same as legacy).
export function neighborAtEndpoint(
  st: PlanCanvasState,
  ourIdx: number,
  ex: number,
  ey: number
): { idx: number; end: string } | null {
  if (!st.wallEndpointMap) return null;
  const key = Math.round(ex * 1000) + '_' + Math.round(ey * 1000);
  const bucket = st.wallEndpointMap.get(key);
  if (!bucket) return null;
  const others = bucket.filter((e) => e.idx !== ourIdx);
  if (others.length !== 1) return null;
  return others[0];
}

// 2D infinite-line intersection; `fallback` when parallel / miter explodes.
export function lineIntersect(
  P1: Pt,
  v1: Pt,
  P2: Pt,
  v2: Pt,
  fallback: Pt
): Pt {
  const det = v1.x * -v2.y - v1.y * -v2.x;
  if (Math.abs(det) < 1e-5) return fallback;
  const dx = P2.x - P1.x,
    dy = P2.y - P1.y;
  const t = (dx * -v2.y - dy * -v2.x) / det;
  if (Math.abs(t) > 4) return fallback; // miter limit
  return { x: P1.x + t * v1.x, y: P1.y + t * v1.y };
}

// Mitered offset points (outer + inner) for one wall endpoint.
export function miterPair(
  corner: Pt,
  signW: number,
  dW: Pt,
  nW: Pt,
  signN: number,
  dN: Pt,
  nN: Pt,
  half: number
): { outer: Pt; inner: Pt } {
  const P_L = { x: corner.x + nW.x * half, y: corner.y + nW.y * half };
  const P_R = { x: corner.x - nW.x * half, y: corner.y - nW.y * half };
  const offL = -signW * signN;
  const Q_L = {
    x: corner.x + offL * nN.x * half,
    y: corner.y + offL * nN.y * half,
  };
  const Q_R = {
    x: corner.x - offL * nN.x * half,
    y: corner.y - offL * nN.y * half,
  };
  return {
    outer: lineIntersect(P_L, dW, Q_L, dN, P_L),
    inner: lineIntersect(P_R, dW, Q_R, dN, P_R),
  };
}

// v495: canvas-Y of an element's centroid AFTER projection — sort
// ASCENDING so far elements draw first (also respects yaw).
function elementIsoDepth(env: PlanEnv, el: El): number {
  let mx = 0,
    my = 0;
  if (el.type === 'wall' || el.type === 'stairs') {
    mx = ((el.x1 as number) + (el.x2 as number)) / 2;
    my = ((el.y1 as number) + (el.y2 as number)) / 2;
  } else if (el.type === 'door') {
    if (el.x1 != null) {
      mx = (el.x1 + (el.x2 as number)) / 2;
      my = ((el.y1 as number) + (el.y2 as number)) / 2;
    } else {
      mx = el.x as number;
      my = el.y as number;
    }
  } else if (el.type === 'camera' || el.type === 'furniture') {
    mx = el.x as number;
    my = el.y as number;
  } else if (el.type === 'room' && el.ring && el.ring.length) {
    let sx = 0,
      sy = 0;
    for (const p of el.ring) {
      sx += p[0];
      sy += p[1];
    }
    mx = sx / el.ring.length;
    my = sy / el.ring.length;
  }
  return project(env, mx, my, 0).y;
}

// v495: VIEW-INDEPENDENT tiebreak key (model-space midpoint) so
// near-coplanar pieces don't flip order as the camera orbits.
function isoModelKey(el: El): number {
  let mx = 0,
    my = 0;
  if (el.type === 'wall' || el.type === 'stairs') {
    mx = ((el.x1 as number) + (el.x2 as number)) / 2;
    my = ((el.y1 as number) + (el.y2 as number)) / 2;
  } else if (el.type === 'door') {
    if (el.x1 != null) {
      mx = (el.x1 + (el.x2 as number)) / 2;
      my = ((el.y1 as number) + (el.y2 as number)) / 2;
    } else {
      mx = el.x as number;
      my = el.y as number;
    }
  } else if (el.type === 'camera' || el.type === 'furniture') {
    mx = el.x as number;
    my = el.y as number;
  } else if (el.type === 'room' && el.ring && el.ring.length) {
    let sx = 0,
      sy = 0;
    for (const p of el.ring) {
      sx += p[0];
      sy += p[1];
    }
    mx = sx / el.ring.length;
    my = sy / el.ring.length;
  }
  return mx * 1000 + my;
}

/* ── wall material / faces / stadium / wall box (5038–5430) ──────────── */

function wallHsl(l: number): string {
  return `hsl(${WALL_HUE_DEG}, ${WALL_SAT_PCT}%, ${l}%)`;
}

interface WallFace {
  poly: Pt[];
  color: string;
  depth: number;
}

// v495: collect a wall as small 3-D FACES tagged with their own depth.
// (Parity port — the current renderPlan path uses split pieces instead,
// exactly like legacy; kept exported for the face-sort variant.)
export function pushWallFaces(
  env: PlanEnv,
  el: El,
  isSelected: boolean,
  faces: WallFace[]
): void {
  const st = env.st;
  const ax = el.x1 as number,
    ay = el.y1 as number,
    bx = el.x2 as number,
    by = el.y2 as number;
  const hasCurve =
    (el.c1x != null && el.c1y != null) || (el.c2x != null && el.c2y != null);
  const off = WALL_THICKNESS_2D_M / 2,
    h = WALL_HEIGHT_2D_M;
  const spine: Array<{ x: number; y: number; nx: number; ny: number }> = [];
  if (hasCurve) {
    const c1x = el.c1x,
      c1y = el.c1y,
      c2x = el.c2x,
      c2y = el.c2y;
    const isCubic = c1x != null && c2x != null;
    const N = 24;
    for (let i = 0; i <= N; i++) {
      const t = i / N,
        mt = 1 - t;
      let px: number, py: number, tx: number, ty: number;
      if (isCubic) {
        px =
          mt * mt * mt * ax +
          3 * mt * mt * t * (c1x as number) +
          3 * mt * t * t * (c2x as number) +
          t * t * t * bx;
        py =
          mt * mt * mt * ay +
          3 * mt * mt * t * (c1y as number) +
          3 * mt * t * t * (c2y as number) +
          t * t * t * by;
        tx =
          3 * mt * mt * ((c1x as number) - ax) +
          6 * mt * t * ((c2x as number) - (c1x as number)) +
          3 * t * t * (bx - (c2x as number));
        ty =
          3 * mt * mt * ((c1y as number) - ay) +
          6 * mt * t * ((c2y as number) - (c1y as number)) +
          3 * t * t * (by - (c2y as number));
      } else {
        const ccx = (c1x != null ? c1x : c2x) as number,
          ccy = (c1y != null ? c1y : c2y) as number;
        px = mt * mt * ax + 2 * mt * t * ccx + t * t * bx;
        py = mt * mt * ay + 2 * mt * t * ccy + t * t * by;
        tx = 2 * mt * (ccx - ax) + 2 * t * (bx - ccx);
        ty = 2 * mt * (ccy - ay) + 2 * t * (by - ccy);
      }
      const tl = Math.hypot(tx, ty) || 1;
      spine.push({ x: px, y: py, nx: -ty / tl, ny: tx / tl });
    }
  } else {
    const dx = bx - ax,
      dy = by - ay,
      len = Math.hypot(dx, dy);
    if (len < 0.01) return;
    const nx = -dy / len,
      ny = dx / len;
    const SEG = 2.2,
      Nn = Math.max(1, Math.ceil(len / SEG));
    for (let i = 0; i <= Nn; i++) {
      const t = i / Nn;
      spine.push({ x: ax + dx * t, y: ay + dy * t, nx, ny });
    }
  }
  const sunLen = Math.hypot(SHADOW_OFS_X, SHADOW_OFS_Y) || 1;
  const sunx = -SHADOW_OFS_X / sunLen,
    suny = -SHADOW_OFS_Y / sunLen;
  const sideCol = (nx: number, ny: number) => {
    if (isSelected) return '#A56B36';
    const lit = (nx * sunx + ny * suny + 1) / 2;
    return wallHsl(
      WALL_SIDE_L_DARK + lit * (WALL_SIDE_L_LIT - WALL_SIDE_L_DARK)
    );
  };
  const topCol = isSelected ? '#FFD60A' : wallHsl(WALL_TOP_L_PCT);
  const push = (
    pts3: Array<{ x: number; y: number; z: number }>,
    color: string
  ) => {
    const poly = pts3.map((p) => project(env, p.x, p.y, p.z));
    let cy = 0;
    for (const q of poly) cy += q.y;
    faces.push({ poly, color, depth: cy / poly.length });
  };
  // v495: back-face culling in yaw space.
  const _yc = Math.cos(st.viewRotation),
    _ys = Math.sin(st.viewRotation);
  const faces2 = (nx: number, ny: number) => nx * _ys + ny * _yc < 0.0001;
  const pushSide = (
    pts3: Array<{ x: number; y: number; z: number }>,
    nx: number,
    ny: number
  ) => {
    if (faces2(nx, ny)) push(pts3, sideCol(nx, ny));
  };
  for (let i = 0; i < spine.length - 1; i++) {
    const p0 = spine[i],
      p1 = spine[i + 1];
    const o0 = { x: p0.x + p0.nx * off, y: p0.y + p0.ny * off };
    const o1 = { x: p1.x + p1.nx * off, y: p1.y + p1.ny * off };
    const j0 = { x: p0.x - p0.nx * off, y: p0.y - p0.ny * off };
    const j1 = { x: p1.x - p1.nx * off, y: p1.y - p1.ny * off };
    pushSide(
      [
        { ...o0, z: 0 },
        { ...o1, z: 0 },
        { ...o1, z: h },
        { ...o0, z: h },
      ],
      p0.nx,
      p0.ny
    );
    pushSide(
      [
        { ...j0, z: 0 },
        { ...j1, z: 0 },
        { ...j1, z: h },
        { ...j0, z: h },
      ],
      -p0.nx,
      -p0.ny
    );
    push(
      [
        { ...o0, z: h },
        { ...o1, z: h },
        { ...j1, z: h },
        { ...j0, z: h },
      ],
      topCol
    );
  }
  const addCap = (
    p: { x: number; y: number; nx: number; ny: number },
    dirSign: number
  ) => {
    const tx = p.ny * dirSign,
      ty = -p.nx * dirSign;
    const arc: Array<{ x: number; y: number; rx: number; ry: number }> = [];
    for (let k = 0; k <= WALL_CAP_SEGMENTS; k++) {
      const ang = -Math.PI / 2 + (k / WALL_CAP_SEGMENTS) * Math.PI;
      const cs = Math.cos(ang),
        sn = Math.sin(ang);
      const rx = cs * tx + sn * p.nx,
        ry = cs * ty + sn * p.ny;
      arc.push({ x: p.x + rx * off, y: p.y + ry * off, rx, ry });
    }
    for (let k = 0; k < arc.length - 1; k++) {
      const a = arc[k],
        b = arc[k + 1];
      push(
        [
          { x: p.x, y: p.y, z: h },
          { x: a.x, y: a.y, z: h },
          { x: b.x, y: b.y, z: h },
        ],
        topCol
      );
      pushSide(
        [
          { x: a.x, y: a.y, z: 0 },
          { x: b.x, y: b.y, z: 0 },
          { x: b.x, y: b.y, z: h },
          { x: a.x, y: a.y, z: h },
        ],
        (a.rx + b.rx) / 2,
        (a.ry + b.ry) / 2
      );
    }
  };
  addCap(spine[spine.length - 1], +1);
  addCap(spine[0], -1);
}

// v495: model-space stadium outline for a wall — the exact shape
// _drawWallBox fills; reused by the shadow layer.
function wallStadiumOutline(el: El, offsetRatio?: number): Pt[] {
  offsetRatio = offsetRatio == null ? 1.0 : offsetRatio;
  const ax = el.x1 as number,
    ay = el.y1 as number,
    bx = el.x2 as number,
    by = el.y2 as number;
  const hasCurve =
    (el.c1x != null && el.c1y != null) || (el.c2x != null && el.c2y != null);
  const spine: Array<{ x: number; y: number; nx: number; ny: number }> = [];
  if (hasCurve) {
    const c1x = el.c1x,
      c1y = el.c1y,
      c2x = el.c2x,
      c2y = el.c2y;
    const isCubic = c1x != null && c2x != null;
    const N = 24;
    for (let i = 0; i <= N; i++) {
      const t = i / N,
        mt = 1 - t;
      let px: number, py: number, tx: number, ty: number;
      if (isCubic) {
        px =
          mt * mt * mt * ax +
          3 * mt * mt * t * (c1x as number) +
          3 * mt * t * t * (c2x as number) +
          t * t * t * bx;
        py =
          mt * mt * mt * ay +
          3 * mt * mt * t * (c1y as number) +
          3 * mt * t * t * (c2y as number) +
          t * t * t * by;
        tx =
          3 * mt * mt * ((c1x as number) - ax) +
          6 * mt * t * ((c2x as number) - (c1x as number)) +
          3 * t * t * (bx - (c2x as number));
        ty =
          3 * mt * mt * ((c1y as number) - ay) +
          6 * mt * t * ((c2y as number) - (c1y as number)) +
          3 * t * t * (by - (c2y as number));
      } else {
        const ccx = (c1x != null ? c1x : c2x) as number;
        const ccy = (c1y != null ? c1y : c2y) as number;
        px = mt * mt * ax + 2 * mt * t * ccx + t * t * bx;
        py = mt * mt * ay + 2 * mt * t * ccy + t * t * by;
        tx = 2 * mt * (ccx - ax) + 2 * t * (bx - ccx);
        ty = 2 * mt * (ccy - ay) + 2 * t * (by - ccy);
      }
      const tlen = Math.hypot(tx, ty) || 1;
      spine.push({ x: px, y: py, nx: -ty / tlen, ny: tx / tlen });
    }
  } else {
    const dx = bx - ax,
      dy = by - ay;
    const len = Math.hypot(dx, dy);
    if (len < 0.01) return [];
    spine.push({ x: ax, y: ay, nx: -dy / len, ny: dx / len });
    spine.push({ x: bx, y: by, nx: -dy / len, ny: dx / len });
  }
  const off = (WALL_THICKNESS_2D_M / 2) * offsetRatio;
  const out: Pt[] = [];
  for (const p of spine) out.push({ x: p.x + p.nx * off, y: p.y + p.ny * off });
  const last = spine[spine.length - 1];
  const tBx = last.ny,
    tBy = -last.nx;
  for (let i = 1; i < WALL_CAP_SEGMENTS; i++) {
    const t = i / WALL_CAP_SEGMENTS,
      ang = Math.PI / 2 - t * Math.PI;
    const lx = off * Math.cos(ang),
      ly = off * Math.sin(ang);
    out.push({
      x: last.x + lx * tBx + ly * last.nx,
      y: last.y + lx * tBy + ly * last.ny,
    });
  }
  for (let i = spine.length - 1; i >= 0; i--) {
    const p = spine[i];
    out.push({ x: p.x - p.nx * off, y: p.y - p.ny * off });
  }
  const first = spine[0];
  const tAx = first.ny,
    tAy = -first.nx;
  for (let i = 1; i < WALL_CAP_SEGMENTS; i++) {
    const t = i / WALL_CAP_SEGMENTS,
      ang = -Math.PI / 2 - t * Math.PI;
    const lx = off * Math.cos(ang),
      ly = off * Math.sin(ang);
    out.push({
      x: first.x + lx * tAx + ly * first.nx,
      y: first.y + lx * tAy + ly * first.ny,
    });
  }
  return out;
}

type WallStage =
  | 'all'
  | 'shadow'
  | 'sides'
  | 'body'
  | 'top'
  | 'topfull'
  | 'topinset'
  | undefined;

function drawWallBox(
  env: PlanEnv,
  ctx: CanvasRenderingContext2D,
  el: El,
  isSelected: boolean,
  stage: WallStage
): void {
  const st = env.st;
  // v495: `stage` controls which layers of the wall to render.
  stage = stage || 'all';
  const drawShadow = stage === 'all' || stage === 'shadow';
  const drawSides = stage === 'all' || stage === 'sides' || stage === 'body';
  const drawTopFull =
    stage === 'all' ||
    stage === 'top' ||
    stage === 'topfull' ||
    stage === 'body';
  const drawTopInset =
    stage === 'all' ||
    stage === 'top' ||
    stage === 'topinset' ||
    stage === 'body';
  const ax = el.x1 as number,
    ay = el.y1 as number,
    bx = el.x2 as number,
    by = el.y2 as number;
  const hasCurve =
    (el.c1x != null && el.c1y != null) || (el.c2x != null && el.c2y != null);

  // Spine — { x, y, nx, ny } with unit normal at each point.
  const spine: Array<{ x: number; y: number; nx: number; ny: number }> = [];
  if (hasCurve) {
    const c1x = el.c1x,
      c1y = el.c1y,
      c2x = el.c2x,
      c2y = el.c2y;
    const isCubic = c1x != null && c2x != null;
    const N = 24;
    for (let i = 0; i <= N; i++) {
      const t = i / N,
        mt = 1 - t;
      let px: number, py: number, tx: number, ty: number;
      if (isCubic) {
        px =
          mt * mt * mt * ax +
          3 * mt * mt * t * (c1x as number) +
          3 * mt * t * t * (c2x as number) +
          t * t * t * bx;
        py =
          mt * mt * mt * ay +
          3 * mt * mt * t * (c1y as number) +
          3 * mt * t * t * (c2y as number) +
          t * t * t * by;
        tx =
          3 * mt * mt * ((c1x as number) - ax) +
          6 * mt * t * ((c2x as number) - (c1x as number)) +
          3 * t * t * (bx - (c2x as number));
        ty =
          3 * mt * mt * ((c1y as number) - ay) +
          6 * mt * t * ((c2y as number) - (c1y as number)) +
          3 * t * t * (by - (c2y as number));
      } else {
        const ccx = (c1x != null ? c1x : c2x) as number;
        const ccy = (c1y != null ? c1y : c2y) as number;
        px = mt * mt * ax + 2 * mt * t * ccx + t * t * bx;
        py = mt * mt * ay + 2 * mt * t * ccy + t * t * by;
        tx = 2 * mt * (ccx - ax) + 2 * t * (bx - ccx);
        ty = 2 * mt * (ccy - ay) + 2 * t * (by - ccy);
      }
      const tlen = Math.hypot(tx, ty) || 1;
      spine.push({ x: px, y: py, nx: -ty / tlen, ny: tx / tlen });
    }
  } else {
    const dx = bx - ax,
      dy = by - ay;
    const len = Math.hypot(dx, dy);
    if (len < 0.01) return;
    spine.push({ x: ax, y: ay, nx: -dy / len, ny: dx / len });
    spine.push({ x: bx, y: by, nx: -dy / len, ny: dx / len });
  }

  const half = WALL_THICKNESS_2D_M / 2;

  // v495: split PIECES have flat butt ends (_capStart/_capEnd false);
  // rounded caps only at the wall's true free ends.
  const capStart = el._capStart !== false;
  const capEnd = el._capEnd !== false;
  const buildOutline = (offsetRatio: number): Pt[] => {
    const off = half * offsetRatio;
    const out: Pt[] = [];
    for (const p of spine) {
      out.push({ x: p.x + p.nx * off, y: p.y + p.ny * off });
    }
    const last = spine[spine.length - 1];
    if (capEnd) {
      const tBx = last.ny,
        tBy = -last.nx;
      for (let i = 1; i < WALL_CAP_SEGMENTS; i++) {
        const t = i / WALL_CAP_SEGMENTS;
        const ang = Math.PI / 2 - t * Math.PI;
        const lx = off * Math.cos(ang);
        const ly = off * Math.sin(ang);
        out.push({
          x: last.x + lx * tBx + ly * last.nx,
          y: last.y + lx * tBy + ly * last.ny,
        });
      }
    }
    for (let i = spine.length - 1; i >= 0; i--) {
      const p = spine[i];
      out.push({ x: p.x - p.nx * off, y: p.y - p.ny * off });
    }
    const first = spine[0];
    if (capStart) {
      const tAx = first.ny,
        tAy = -first.nx;
      for (let i = 1; i < WALL_CAP_SEGMENTS; i++) {
        const t = i / WALL_CAP_SEGMENTS;
        const ang = -Math.PI / 2 - t * Math.PI;
        const lx = off * Math.cos(ang);
        const ly = off * Math.sin(ang);
        out.push({
          x: first.x + lx * tAx + ly * first.nx,
          y: first.y + lx * tAy + ly * first.ny,
        });
      }
    }
    return out;
  };

  const fullOutline = buildOutline(1.0);
  const bevelOutline = buildOutline(1.0 - WALL_TOP_BEVEL_PCT);

  // v495: butt-end side faces are internal — skip them or they show as a
  // thin seam band across the wall at every crossing.
  const _buttEdgeB = capEnd ? -1 : spine.length - 1;
  const _buttEdgeA = capStart ? -1 : fullOutline.length - 1;

  const colorTop = isSelected ? '#FFD60A' : wallHsl(WALL_TOP_L_PCT);
  const colorBev = isSelected ? '#FFE38C' : wallHsl(WALL_BEV_L_PCT);

  const pBase = fullOutline.map((p) => project(env, p.x, p.y, 0));

  const drawPath = (pts: Pt[]) => {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
  };

  // Soft directional shadow — thrown in a FIXED world direction (model-
  // space offset) so it rotates WITH the building as the camera orbits.
  if (drawShadow) {
    const pShadow = fullOutline.map((p) =>
      project(env, p.x + SHADOW_OFS_X, p.y + SHADOW_OFS_Y, 0)
    );
    ctx.save();
    ctx.shadowColor = `rgba(0, 0, 0, ${WALL_SHADE_ALPHA})`;
    ctx.shadowBlur = 13;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    ctx.fillStyle = `rgba(0, 0, 0, ${WALL_SHADE_ALPHA})`;
    drawPath(pShadow);
    ctx.fill();
    ctx.restore();
  }

  if (st.viewTilt < 0.01) {
    // Flat top-down — bevel rim around a darker centre, no edge stroke.
    if (drawTopFull) {
      ctx.fillStyle = colorBev;
      drawPath(pBase);
      ctx.fill();
    }
    if (drawTopInset) {
      const pInset = bevelOutline.map((p) => project(env, p.x, p.y, 0));
      ctx.fillStyle = colorTop;
      drawPath(pInset);
      ctx.fill();
    }
    return;
  }

  // Tilted — extrude the stadium up to the wall height.
  const pTop = fullOutline.map((p) => project(env, p.x, p.y, WALL_HEIGHT_2D_M));

  if (drawSides) {
    const n = fullOutline.length;
    let cx = 0,
      cy = 0;
    for (const p of fullOutline) {
      cx += p.x;
      cy += p.y;
    }
    cx /= n;
    cy /= n;
    const sunLen = Math.hypot(SHADOW_OFS_X, SHADOW_OFS_Y) || 1;
    const sunx = -SHADOW_OFS_X / sunLen,
      suny = -SHADOW_OFS_Y / sunLen;
    const sides: Array<{
      b0: Pt;
      b1: Pt;
      t0: Pt;
      t1: Pt;
      depth: number;
      color: string;
    }> = [];
    for (let i = 0; i < n; i++) {
      if (i === _buttEdgeB || i === _buttEdgeA) continue; // v495: internal join
      const j = (i + 1) % n;
      const mi = fullOutline[i],
        mj = fullOutline[j];
      let nx = mj.y - mi.y,
        ny = -(mj.x - mi.x);
      const nlen = Math.hypot(nx, ny) || 1;
      nx /= nlen;
      ny /= nlen;
      const midx = (mi.x + mj.x) / 2,
        midy = (mi.y + mj.y) / 2;
      if ((midx - cx) * nx + (midy - cy) * ny < 0) {
        nx = -nx;
        ny = -ny;
      }
      const lit = (nx * sunx + ny * suny + 1) / 2;
      const lpct =
        WALL_SIDE_L_DARK + lit * (WALL_SIDE_L_LIT - WALL_SIDE_L_DARK);
      sides.push({
        b0: pBase[i],
        b1: pBase[j],
        t0: pTop[i],
        t1: pTop[j],
        depth: (pBase[i].y + pBase[j].y) / 2,
        color: isSelected ? '#A56B36' : wallHsl(lpct),
      });
    }
    sides.sort((a, b) => a.depth - b.depth); // small Y = far → drawn first

    for (const s of sides) {
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.moveTo(s.b0.x, s.b0.y);
      ctx.lineTo(s.b1.x, s.b1.y);
      ctx.lineTo(s.t1.x, s.t1.y);
      ctx.lineTo(s.t0.x, s.t0.y);
      ctx.closePath();
      ctx.fill();
    }
  }

  if (drawTopFull) {
    ctx.fillStyle = colorBev;
    drawPath(pTop);
    ctx.fill();
  }
  if (drawTopInset) {
    const pTopBevel = bevelOutline.map((p) =>
      project(env, p.x, p.y, WALL_HEIGHT_2D_M)
    );
    ctx.fillStyle = colorTop;
    drawPath(pTopBevel);
    ctx.fill();
  }
}

/* ── wall clip / split / subdivide (5772–5871) ───────────────────────── */

// v495: clip a straight wall against THIS FLOOR's footprint.
function clipWallToFootprint(env: PlanEnv, el: El): El[] {
  if (el._perimeter) return [el];
  if (el.c1x != null || el.c2x != null) return [el]; // skip curves
  const polys = env.floorPolys();
  if (!polys.length) return [el];
  const ax = el.x1 as number,
    ay = el.y1 as number,
    bx = el.x2 as number,
    by = el.y2 as number;
  const ts = [0, 1];
  for (const poly of polys) {
    const ring = poly.ring as number[][];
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
  const out: El[] = [];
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
    out.push({
      type: 'wall',
      x1: ax + (bx - ax) * t0,
      y1: ay + (by - ay) * t0,
      x2: ax + (bx - ax) * t1,
      y2: ay + (by - ay) * t1,
    });
  }
  return out;
}

// v495: split a straight wall at every crossing with ANOTHER wall.
// Internal split ends are flat butts; real free ends keep rounded caps.
function splitWallAtCrossings(el: El, allWalls: El[]): El[] {
  if (el.c1x != null || el.c2x != null) return [el]; // skip curves
  const ax = el.x1 as number,
    ay = el.y1 as number,
    bx = el.x2 as number,
    by = el.y2 as number;
  const ts = [0, 1];
  for (const o of allWalls) {
    if (o === el) continue;
    if (o.c1x != null || o.c2x != null) continue;
    const t = segIntersectT(
      ax,
      ay,
      bx,
      by,
      o.x1 as number,
      o.y1 as number,
      o.x2 as number,
      o.y2 as number
    );
    if (t != null && t > 1e-4 && t < 1 - 1e-4) ts.push(t);
  }
  if (ts.length === 2) return [el];
  ts.sort((p, q) => p - q);
  const out: El[] = [];
  for (let i = 0; i < ts.length - 1; i++) {
    const t0 = ts[i],
      t1 = ts[i + 1];
    if (t1 - t0 < 1e-4) continue;
    out.push({
      type: 'wall',
      x1: ax + (bx - ax) * t0,
      y1: ay + (by - ay) * t0,
      x2: ax + (bx - ax) * t1,
      y2: ay + (by - ay) * t1,
      _capStart: out.length === 0 && i === 0,
      _capEnd: i === ts.length - 2,
      _perimeter: el._perimeter,
    });
  }
  return out.length ? out : [el];
}

// v495: subdivide a straight wall piece into shorter collinear sub-pieces
// (tighter depth range near crossings; internal joins are flat butts).
export function subdivideWall(el: El, maxLenM: number): El[] {
  if (el.c1x != null || el.c2x != null) return [el];
  const dx = (el.x2 as number) - (el.x1 as number),
    dy = (el.y2 as number) - (el.y1 as number);
  const len = Math.hypot(dx, dy);
  if (len <= maxLenM) return [el];
  const n = Math.ceil(len / maxLenM);
  const out: El[] = [];
  for (let i = 0; i < n; i++) {
    const t0 = i / n,
      t1 = (i + 1) / n;
    out.push({
      type: 'wall',
      x1: (el.x1 as number) + dx * t0,
      y1: (el.y1 as number) + dy * t0,
      x2: (el.x1 as number) + dx * t1,
      y2: (el.y1 as number) + dy * t1,
      _capStart: i === 0 && el._capStart !== false,
      _capEnd: i === n - 1 && el._capEnd !== false,
      _perimeter: el._perimeter,
    });
  }
  return out;
}

// legacy `_wallSegsForRender` — doors become wall OPENINGS at render time
// (subtractDoorsFromWall), each remaining piece clipped to the footprint.
// Perimeter / curved walls pass through whole (curve control points kept —
// the plan-geometry port's subtractDoorsFromWall drops them, so bypass it
// for those cases exactly like the legacy early-returns did).
function wallSegsRender(env: PlanEnv, wallEl: El): El[] {
  const els = asEls(env.els());
  const doors = els.filter(
    (e) => e.type === 'door' && e.x1 != null && e.x2 != null
  );
  if (
    wallEl._perimeter ||
    wallEl.c1x != null ||
    wallEl.c2x != null ||
    !doors.length
  ) {
    return clipWallToFootprint(env, wallEl);
  }
  const out: El[] = [];
  for (const piece of subtractDoorsFromWall(
    wallEl as never,
    doors as never[]
  )) {
    for (const seg of clipWallToFootprint(env, piece as El)) out.push(seg);
  }
  return out;
}

/* ── room colours + interior point (6319–6367) ───────────────────────── */

export function roomColor(i: number): string {
  const P = [
    '#3D75F4',
    '#17B2A3',
    '#E8A317',
    '#E5634D',
    '#9B6DE8',
    '#36B37E',
    '#E5639E',
    '#3BB7D6',
    '#8FBF3F',
    '#F2784B',
  ];
  return P[((i % P.length) + P.length) % P.length];
}

function hexToRgb(hex: string): [number, number, number] {
  const h = String(hex || '').replace('#', '');
  if (h.length < 6) return [61, 117, 244];
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

// Colour for a room: its own colour if set, else off-white (v511 default).
function roomRGB(el: El): [number, number, number] {
  if (el.color) return hexToRgb(el.color);
  return [237, 234, 226];
}

// A point guaranteed to lie inside the ring (centroid if inside, else a
// scanline midpoint) — reliable for non-convex / merged rooms.
function interiorPoint(ring: number[][]): [number, number] {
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
    if (yi > cy !== yj > cy) {
      xs.push(ring[i][0] + ((cy - yi) / (yj - yi)) * (ring[j][0] - ring[i][0]));
    }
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

/* ── drawElement + furniture (5434–5724) ─────────────────────────────── */

// v495: furniture footprint (metres) by sub-type.
function furnDims(sub?: string): { w: number; d: number } {
  switch (sub) {
    case 'sofa1':
      return { w: 0.9, d: 0.85 };
    case 'sofa2':
      return { w: 1.6, d: 0.85 };
    case 'sofa3':
      return { w: 2.2, d: 0.85 };
    case 'desk':
    default:
      return { w: 1.4, d: 0.7 };
  }
}

// v495: furniture as flat plan-view line-art (same style as the door symbol).
function drawFurniture(
  env: PlanEnv,
  ctx: CanvasRenderingContext2D,
  el: El,
  sel: boolean
): void {
  const dm = furnDims(el.sub);
  const rot = ((el.rot || 0) * Math.PI) / 180;
  const c = Math.cos(rot),
    s = Math.sin(rot);
  const hw = dm.w / 2,
    hd = dm.d / 2;
  const poly = (pts: number[][], close?: boolean) => {
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const mx = (el.x as number) + pts[i][0] * c - pts[i][1] * s;
      const my = (el.y as number) + pts[i][0] * s + pts[i][1] * c;
      const q = project(env, mx, my, 0);
      if (i === 0) ctx.moveTo(q.x, q.y);
      else ctx.lineTo(q.x, q.y);
    }
    if (close) ctx.closePath();
    ctx.stroke();
  };
  ctx.save();
  ctx.strokeStyle = sel ? '#FFD60A' : 'rgba(150, 185, 255, 0.95)';
  ctx.lineWidth = sel ? 2 : 1.4;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (el.sub === 'desk') {
    poly(
      [
        [-hw, -hd],
        [hw, -hd],
        [hw, hd],
        [-hw, hd],
      ],
      true
    ); // desk top
    const cw = 0.44,
      cd = 0.44,
      cy = hd + 0.32; // chair in front (+Y)
    poly(
      [
        [-cw / 2, cy - cd / 2],
        [cw / 2, cy - cd / 2],
        [cw / 2, cy + cd / 2],
        [-cw / 2, cy + cd / 2],
      ],
      true
    );
  } else {
    const arm = 0.18,
      back = 0.2;
    poly(
      [
        [-hw, -hd],
        [hw, -hd],
        [hw, hd],
        [-hw, hd],
      ],
      true
    ); // outer footprint
    poly([
      [-hw + arm, -hd + back],
      [hw - arm, -hd + back],
    ]); // backrest line
    poly([
      [-hw + arm, -hd],
      [-hw + arm, hd],
    ]); // left arm
    poly([
      [hw - arm, -hd],
      [hw - arm, hd],
    ]); // right arm
    const n = el.sub === 'sofa1' ? 1 : el.sub === 'sofa2' ? 2 : 3;
    const sL = -hw + arm,
      sR = hw - arm,
      sW = sR - sL;
    for (let k = 1; k < n; k++) {
      const x = sL + sW * (k / n);
      poly([
        [x, -hd + back],
        [x, hd],
      ]); // cushion dividers
    }
  }
  ctx.restore();
}

export interface DrawElementOpts {
  selected?: boolean;
  idx?: number;
  els?: El[];
  stage?: WallStage;
}

export function drawElement(
  env: PlanEnv,
  ctx: CanvasRenderingContext2D,
  el: El,
  opts?: DrawElementOpts
): void {
  const st = env.st;
  const isSelected = !!(opts && opts.selected);
  const stage = opts && opts.stage;
  if (el.type === 'wall') {
    // Note: wall kind (el.k — solid/glass/hidden) only differentiates in the
    // true-3D pass; the 2.5D canvas draws all kinds identically (legacy).
    drawWallBox(env, ctx, el, isSelected, stage);
  } else if (el.type === 'door') {
    // v495: door symbol honours sw (hinge end + opening side) and ang.
    if (el.x1 == null || el.x2 == null) return; // ignore any legacy point door
    const sw = el.sw || 0;
    const hingeX1 = (sw & 1) === 0;
    const side = (sw & 2) === 0 ? 1 : -1;
    const hx = hingeX1 ? el.x1 : el.x2,
      hy = (hingeX1 ? el.y1 : el.y2) as number;
    const fx = hingeX1 ? el.x2 : el.x1,
      fy = (hingeX1 ? el.y2 : el.y1) as number;
    const w = Math.hypot(fx - hx, fy - hy);
    if (w < 0.05) return;
    const ux = (fx - hx) / w,
      uy = (fy - hy) / w;
    const jnx = -uy,
      jny = ux; // jamb-tick perpendicular
    ctx.save();
    ctx.strokeStyle = isSelected ? '#FFD60A' : 'rgba(150, 185, 255, 0.95)';
    ctx.lineWidth = isSelected ? 2 : 1.4;
    ctx.lineCap = 'round';
    const jh = WALL_THICKNESS_2D_M * 0.5 + 0.05;
    for (const j of [
      [el.x1, el.y1 as number],
      [el.x2, el.y2 as number],
    ]) {
      const a = project(
        env,
        (j[0] as number) + jnx * jh,
        (j[1] as number) + jny * jh,
        0
      );
      const b2 = project(
        env,
        (j[0] as number) - jnx * jh,
        (j[1] as number) - jny * jh,
        0
      );
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b2.x, b2.y);
      ctx.stroke();
    }
    const a0 = Math.atan2(fy - hy, fx - hx);
    const deg = el.ang === 180 ? 180 : el.ang === 45 ? 45 : 90;
    const sweep = (side * deg * Math.PI) / 180;
    const aL = a0 + sweep;
    const hinge = project(env, hx, hy, 0);
    const leafEnd = project(
      env,
      hx + Math.cos(aL) * w,
      hy + Math.sin(aL) * w,
      0
    );
    ctx.beginPath();
    ctx.moveTo(hinge.x, hinge.y);
    ctx.lineTo(leafEnd.x, leafEnd.y);
    ctx.stroke();
    const SEG = deg === 180 ? 28 : deg === 45 ? 8 : 14;
    ctx.beginPath();
    for (let i = 0; i <= SEG; i++) {
      const ang = a0 + sweep * (i / SEG);
      const p = project(env, hx + w * Math.cos(ang), hy + w * Math.sin(ang), 0);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.restore();
  } else if (el.type === 'stairs') {
    // v495: stairs = pencil-drawn architectural symbol on the floor.
    const w_m = Math.abs((el.x2 as number) - (el.x1 as number));
    const h_m = Math.abs((el.y2 as number) - (el.y1 as number));
    if (w_m < 0.01 || h_m < 0.01) return;
    const cx_m = ((el.x1 as number) + (el.x2 as number)) / 2;
    const cy_m = ((el.y1 as number) + (el.y2 as number)) / 2;
    const rot = el.rotation || 0;
    const cr = Math.cos(rot),
      sr = Math.sin(rot);
    const loc = (lx: number, ly: number) => {
      const mx = cx_m + lx * cr - ly * sr;
      const my = cy_m + lx * sr + ly * cr;
      return project(env, mx, my, 0);
    };
    const c0 = loc(-w_m / 2, -h_m / 2);
    const c1 = loc(w_m / 2, -h_m / 2);
    const c2 = loc(w_m / 2, h_m / 2);
    const c3 = loc(-w_m / 2, h_m / 2);
    const longSideM = Math.max(w_m, h_m);
    // One step per 0.28 m of climb length, clamped to a sensible range.
    const steps = Math.max(3, Math.min(18, Math.round(longSideM / 0.28)));

    ctx.strokeStyle = isSelected ? '#FFD60A' : 'rgba(40, 45, 55, 0.82)';
    ctx.lineWidth = isSelected ? 1.8 : 1.4;
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';
    ctx.beginPath();
    ctx.moveTo(c0.x, c0.y);
    ctx.lineTo(c1.x, c1.y);
    ctx.lineTo(c2.x, c2.y);
    ctx.lineTo(c3.x, c3.y);
    ctx.closePath();
    ctx.stroke();
    // Step dividers — perpendicular to the climb direction.
    ctx.lineWidth = isSelected ? 1.4 : 1.0;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      let p1: Pt, p2: Pt;
      if (w_m > h_m) {
        p1 = loc(-w_m / 2 + w_m * t, -h_m / 2);
        p2 = loc(-w_m / 2 + w_m * t, h_m / 2);
      } else {
        p1 = loc(-w_m / 2, -h_m / 2 + h_m * t);
        p2 = loc(w_m / 2, -h_m / 2 + h_m * t);
      }
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }
    // Up-direction arrow down the spine of the staircase.
    ctx.lineWidth = isSelected ? 1.4 : 1.1;
    ctx.strokeStyle = isSelected ? '#FFD60A' : 'rgba(40, 45, 55, 0.55)';
    const pad = 0.25;
    let pA: Pt, pB: Pt, perpA1: Pt, perpA2: Pt;
    if (w_m > h_m) {
      pA = loc(-w_m / 2 + pad, 0);
      pB = loc(w_m / 2 - pad, 0);
      perpA1 = loc(w_m / 2 - pad - 0.22, -0.11);
      perpA2 = loc(w_m / 2 - pad - 0.22, 0.11);
    } else {
      pA = loc(0, -h_m / 2 + pad);
      pB = loc(0, h_m / 2 - pad);
      perpA1 = loc(-0.11, h_m / 2 - pad - 0.22);
      perpA2 = loc(0.11, h_m / 2 - pad - 0.22);
    }
    ctx.beginPath();
    ctx.moveTo(pA.x, pA.y);
    ctx.lineTo(pB.x, pB.y);
    ctx.moveTo(perpA1.x, perpA1.y);
    ctx.lineTo(pB.x, pB.y);
    ctx.lineTo(perpA2.x, perpA2.y);
    ctx.stroke();
  } else if (el.type === 'room') {
    if (!el.ring || el.ring.length < 3) return;
    // v495: a Void room is a floor cutout — thin dashed outline only.
    if (el.rk === 'void') {
      ctx.save();
      ctx.beginPath();
      const q0 = modelToCanvas(env, el.ring[0][0], el.ring[0][1]);
      ctx.moveTo(q0.x, q0.y);
      for (let i = 1; i < el.ring.length; i++) {
        const qi = modelToCanvas(env, el.ring[i][0], el.ring[i][1]);
        ctx.lineTo(qi.x, qi.y);
      }
      ctx.closePath();
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = isSelected ? '#FFD60A' : 'rgba(150, 185, 255, 0.7)';
      ctx.lineWidth = isSelected ? 2 : 1.3;
      ctx.stroke();
      ctx.restore();
      return;
    }
    // v495: filled polygon tinted by the room's own colour + inset shadow.
    const [r, g, b] = roomRGB(el);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetX = 2;
    ctx.shadowOffsetY = 3;
    ctx.beginPath();
    const p0 = modelToCanvas(env, el.ring[0][0], el.ring[0][1]);
    ctx.moveTo(p0.x, p0.y);
    for (let i = 1; i < el.ring.length; i++) {
      const pi = modelToCanvas(env, el.ring[i][0], el.ring[i][1]);
      ctx.lineTo(pi.x, pi.y);
    }
    ctx.closePath();
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.22)`;
    ctx.strokeStyle = isSelected ? '#FFD60A' : `rgba(${r}, ${g}, ${b}, 0.95)`;
    ctx.lineWidth = isSelected ? 3 : 1.8;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    // Label (room name) at a guaranteed-interior point.
    const cen = interiorPoint(el.ring);
    const cc = modelToCanvas(env, cen[0], cen[1]);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.font = '600 12px "DM Sans","IBM Plex Sans Arabic",system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(el.name || 'Room', cc.x, cc.y);
  } else if (el.type === 'camera') {
    // (v599 legacy skipped this in 3D mode; 3b is always 2D.)
    // FOV cone + dot. Rotation is degrees CW from north (positive Y).
    const c = modelToCanvas(env, el.x as number, el.y as number);
    const rot = (((el.rotation || 0) - 90) * Math.PI) / 180;
    const fov = ((el.fov || 90) * Math.PI) / 180;
    const range = (el.range || 8) * st.planScale;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.arc(c.x, c.y, range, rot - fov / 2, rot + fov / 2);
    ctx.closePath();
    const grad = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, range);
    grad.addColorStop(
      0,
      isSelected ? 'rgba(255,214,10,0.35)' : 'rgba(94,227,165,0.35)'
    );
    grad.addColorStop(
      1,
      isSelected ? 'rgba(255,214,10,0.00)' : 'rgba(94,227,165,0.00)'
    );
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = isSelected
      ? 'rgba(255,214,10,0.85)'
      : 'rgba(94,227,165,0.75)';
    ctx.lineWidth = 1;
    ctx.stroke();
    // v591: camera marker matched to the home-page badge — glassy disc.
    const R = 13;
    const tint = isSelected ? '255,214,10' : '94,227,165';
    ctx.beginPath();
    ctx.arc(c.x, c.y + 1.5, R, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fill(); // soft shadow
    ctx.beginPath();
    ctx.arc(c.x, c.y, R, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(' + tint + ',0.30)';
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.stroke();
    // camera glyph (20-unit viewBox; scale to ~28px like the badge)
    const glyph = camGlyph();
    if (glyph) {
      ctx.save();
      const g = 1.4;
      ctx.translate(c.x - 10 * g, c.y - 10 * g);
      ctx.scale(g, g);
      ctx.fillStyle = '#fff';
      ctx.fill(glyph);
      ctx.restore();
    }
    // v685: small direction triangle just outside the badge edge.
    {
      const baseD = R + 2.5;
      const tipD = R + 10;
      const halfW = 5;
      const dx = Math.cos(rot),
        dy = Math.sin(rot);
      const px = -dy,
        py = dx;
      const tipX = c.x + dx * tipD,
        tipY = c.y + dy * tipD;
      const baseX = c.x + dx * baseD,
        baseY = c.y + dy * baseD;
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(baseX + px * halfW, baseY + py * halfW);
      ctx.lineTo(baseX - px * halfW, baseY - py * halfW);
      ctx.closePath();
      ctx.fillStyle = isSelected
        ? 'rgba(255,214,10,0.95)'
        : 'rgba(94,227,165,0.95)';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(10,16,34,0.85)';
      ctx.stroke();
    }
  } else if (el.type === 'furniture') {
    drawFurniture(env, ctx, el, isSelected);
  }
}

/* ── selection bbox + transform handles ──────────────────────────────── */

function bboxOfElement(
  el: El
): { minX: number; minY: number; maxX: number; maxY: number } | null {
  if (el.type === 'room' && el.ring && el.ring.length) {
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const p of el.ring) {
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[1] > maxY) maxY = p[1];
    }
    return { minX, minY, maxX, maxY };
  }
  if (el.type === 'wall' || el.type === 'stairs') {
    return {
      minX: Math.min(el.x1 as number, el.x2 as number),
      maxX: Math.max(el.x1 as number, el.x2 as number),
      minY: Math.min(el.y1 as number, el.y2 as number),
      maxY: Math.max(el.y1 as number, el.y2 as number),
    };
  }
  if (el.type === 'door') {
    const r = el.radius != null ? el.radius : 0.85;
    return {
      minX: (el.x as number) - r,
      maxX: (el.x as number) + r,
      minY: (el.y as number) - r,
      maxY: (el.y as number) + r,
    };
  }
  if (el.type === 'camera') {
    const pad = 1;
    return {
      minX: (el.x as number) - pad,
      maxX: (el.x as number) + pad,
      minY: (el.y as number) - pad,
      maxY: (el.y as number) + pad,
    };
  }
  return null;
}

export interface TransformHandle {
  key: string;
  cx: number;
  cy: number;
}

// The 9 transform handles (8 bbox + 1 rotate) in CANVAS pixels (v495).
// Exported — the interaction module hit-tests the same handles.
export function transformHandlesFor(env: PlanEnv, el: El): TransformHandle[] {
  const bb = bboxOfElement(el);
  if (!bb) return [];
  let nwC: Pt, neC: Pt, seC: Pt, swC: Pt, nC: Pt, sC: Pt, eC: Pt, wC: Pt;

  if (el.type === 'camera') {
    const center = modelToCanvas(env, el.x as number, el.y as number);
    const half = 32; // constant — 64×64 px bbox
    nwC = { x: center.x - half, y: center.y - half };
    neC = { x: center.x + half, y: center.y - half };
    seC = { x: center.x + half, y: center.y + half };
    swC = { x: center.x - half, y: center.y + half };
    nC = { x: center.x, y: center.y - half };
    sC = { x: center.x, y: center.y + half };
    eC = { x: center.x + half, y: center.y };
    wC = { x: center.x - half, y: center.y };
  } else {
    const PAD = 1.0;
    const minX = bb.minX - PAD,
      maxX = bb.maxX + PAD;
    const minY = bb.minY - PAD,
      maxY = bb.maxY + PAD;
    nwC = modelToCanvas(env, minX, maxY);
    nC = modelToCanvas(env, (minX + maxX) / 2, maxY);
    neC = modelToCanvas(env, maxX, maxY);
    eC = modelToCanvas(env, maxX, (minY + maxY) / 2);
    seC = modelToCanvas(env, maxX, minY);
    sC = modelToCanvas(env, (minX + maxX) / 2, minY);
    swC = modelToCanvas(env, minX, minY);
    wC = modelToCanvas(env, minX, (minY + maxY) / 2);
    // v495: pad the bbox out to a minimum in canvas pixels.
    const MIN_PX = 88;
    const wPx = neC.x - nwC.x;
    const hPx = swC.y - nwC.y;
    if (Math.abs(wPx) < MIN_PX || Math.abs(hPx) < MIN_PX) {
      const cx = (nwC.x + seC.x) / 2,
        cy = (nwC.y + seC.y) / 2;
      const halfW = Math.max(Math.abs(wPx) / 2, MIN_PX / 2);
      const halfH = Math.max(Math.abs(hPx) / 2, MIN_PX / 2);
      nwC = { x: cx - halfW, y: cy - halfH };
      neC = { x: cx + halfW, y: cy - halfH };
      seC = { x: cx + halfW, y: cy + halfH };
      swC = { x: cx - halfW, y: cy + halfH };
      nC = { x: cx, y: cy - halfH };
      sC = { x: cx, y: cy + halfH };
      eC = { x: cx + halfW, y: cy };
      wC = { x: cx - halfW, y: cy };
    }
  }

  // Rotate handle: 28 pixels above the top-centre handle.
  let rotC: Pt = { x: nC.x, y: nC.y - 28 };

  // v495: stair/door rotation — rotate every handle around the centre.
  const elRot = el.rotation || 0;
  if ((el.type === 'stairs' || el.type === 'door') && elRot !== 0) {
    let cx: number, cy: number;
    if (el.type === 'door') {
      const c = modelToCanvas(env, el.x as number, el.y as number);
      cx = c.x;
      cy = c.y;
    } else {
      cx = (nwC.x + seC.x) / 2;
      cy = (nwC.y + seC.y) / 2;
    }
    // Canvas Y is flipped relative to model, so we apply -rot.
    const cosR = Math.cos(-elRot),
      sinR = Math.sin(-elRot);
    const rotateAround = (p: Pt): Pt => {
      const dx = p.x - cx,
        dy = p.y - cy;
      return { x: cx + dx * cosR - dy * sinR, y: cy + dx * sinR + dy * cosR };
    };
    nwC = rotateAround(nwC);
    neC = rotateAround(neC);
    seC = rotateAround(seC);
    swC = rotateAround(swC);
    nC = rotateAround(nC);
    sC = rotateAround(sC);
    eC = rotateAround(eC);
    wC = rotateAround(wC);
    rotC = rotateAround(rotC);
  }

  return [
    { key: 'nw', cx: nwC.x, cy: nwC.y },
    { key: 'n', cx: nC.x, cy: nC.y },
    { key: 'ne', cx: neC.x, cy: neC.y },
    { key: 'e', cx: eC.x, cy: eC.y },
    { key: 'se', cx: seC.x, cy: seC.y },
    { key: 's', cx: sC.x, cy: sC.y },
    { key: 'sw', cx: swC.x, cy: swC.y },
    { key: 'w', cx: wC.x, cy: wC.y },
    { key: 'rot', cx: rotC.x, cy: rotC.y },
  ];
}

// The "effective" tool — Cmd held overrides with Direct, but only when
// something is selected (v495).
function effectiveTool(st: PlanCanvasState): string {
  if (st.cmdHeld && (st.selectedElIdx >= 0 || st.lastSelectedVertex)) {
    return 'direct';
  }
  return st.activeTool;
}

// Mirror of point (px, py) across pivot (ox, oy).
function mirror(px: number, py: number, ox: number, oy: number): Pt {
  return { x: 2 * ox - px, y: 2 * oy - py };
}

/* ── renderPlan — the master repaint (3756–4569) ─────────────────────── */

export function renderPlan(env: PlanEnv): void {
  const st = env.st;
  const ctx = env.ctx;
  const canvas = env.canvas;
  if (!ctx || !canvas) return;
  // (legacy synced the wall-kind toolbar here via _wkLastSel/_syncWallKindUI
  //  — controller-side UI; wire through env.onSelectionChange instead.)
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  ctx.save();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#080d1c';
  ctx.fillRect(0, 0, w, h);
  drawPlanGrid(env, ctx, w, h);

  const _ringPath = (ring: number[][]) => {
    ctx.beginPath();
    const a0 = modelToCanvas(env, ring[0][0], ring[0][1]);
    ctx.moveTo(a0.x, a0.y);
    for (let i = 1; i < ring.length; i++) {
      const p = modelToCanvas(env, ring[i][0], ring[i][1]);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
  };

  // (1) Building footprint — every polygon (all floors), faint.
  for (const p of allBuildingPolys(env)) {
    if (!p.ring || p.ring.length < 3) continue;
    _ringPath(p.ring);
    ctx.fillStyle = 'rgba(120, 150, 200, 0.06)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(140, 170, 220, 0.30)';
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // (2) WALL SHADOW LAYER — v495. Solid wall shapes smeared along the
  // sun throw onto an offscreen canvas, composited back through a real
  // Gaussian blur at low opacity (uniformly soft, no double-darkening).
  const floorPolys = env.floorPolys();
  if (floorPolys.length && env.gId) {
    const _dpr = Math.min(window.devicePixelRatio || 1, 2);
    const SH_TX = SHADOW_OFS_X * 1.7,
      SH_TY = SHADOW_OFS_Y * 1.7;
    if (!st.shadowCanvas) {
      st.shadowCanvas = document.createElement('canvas');
    }
    if (st.shadowCanvas.width !== canvas.width)
      st.shadowCanvas.width = canvas.width;
    if (st.shadowCanvas.height !== canvas.height)
      st.shadowCanvas.height = canvas.height;
    const sctx = st.shadowCanvas.getContext('2d') as CanvasRenderingContext2D;
    sctx.setTransform(_dpr, 0, 0, _dpr, 0, 0);
    sctx.clearRect(0, 0, w, h);
    sctx.fillStyle = '#000';
    const fillOutline = (pts: Pt[]) => {
      if (!pts || !pts.length) return;
      sctx.beginPath();
      sctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) sctx.lineTo(pts[i].x, pts[i].y);
      sctx.closePath();
      sctx.fill();
    };
    // Every wall shadow caster: perimeter + clipped interior.
    const shadowWalls = asEls(
      buildPerimeterWallsFor(floorPolys) as unknown as PlanElement[]
    );
    const elsForShadow = asEls(env.els());
    for (const e of elsForShadow) {
      if (e.type !== 'wall') continue;
      for (const seg of clipWallToFootprint(env, e)) shadowWalls.push(seg);
    }
    // v495: SMEAR each wall footprint from base to the full sun throw;
    // step count scales with the throw's on-screen pixel length.
    const _sp0 = project(env, 0, 0, 0),
      _sp1 = project(env, SH_TX, SH_TY, 0);
    const _throwPx = Math.hypot(_sp1.x - _sp0.x, _sp1.y - _sp0.y);
    const STEPS = Math.max(7, Math.min(60, Math.ceil(_throwPx / 2)));
    for (const wseg of shadowWalls) {
      const outline = wallStadiumOutline(wseg, 1.0);
      if (!outline.length) continue;
      for (let k = 0; k <= STEPS; k++) {
        const f = k / STEPS;
        const pts = outline.map((p) =>
          project(env, p.x + SH_TX * f, p.y + SH_TY * f, 0)
        );
        fillOutline(pts);
      }
    }
    ctx.save();
    ctx.globalAlpha = 0.42;
    if (typeof ctx.filter !== 'undefined') ctx.filter = 'blur(6px)';
    ctx.drawImage(st.shadowCanvas, 0, 0, w, h);
    ctx.filter = 'none';
    ctx.restore();
  }
  // (3) Current-floor slab fill — clean, drawn on top of the shadow.
  for (const p of floorPolys) {
    if (!p.ring) continue;
    _ringPath(p.ring);
    ctx.fillStyle = 'rgba(58, 86, 132, 0.42)';
    ctx.fill();
  }
  // v495: carve void rooms (cutouts) out of the slab.
  if (env.gId) {
    const _voids = asEls(env.els()).filter(
      (e) =>
        e.type === 'room' && e.rk === 'void' && e.ring && e.ring.length >= 3
    );
    if (_voids.length) {
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = '#000';
      for (const v of _voids) {
        _ringPath(v.ring as number[][]);
        ctx.fill();
      }
      ctx.restore();
    }
  }
  // Saved drawn elements for this floor.
  if (env.gId) {
    const els = asEls(env.els());
    // v495: synthesize the perimeter walls — render like user walls but
    // aren't part of `els` (can't be selected / moved / deleted).
    const perimeterWalls = asEls(
      buildPerimeterWallsFor(floorPolys) as unknown as PlanElement[]
    );
    // v495: wall-endpoint map ONCE per render; cleared after the pass.
    st.wallEndpointMap = buildWallEndpointMap(
      els
    ) as PlanCanvasState['wallEndpointMap'];
    if (st.viewTilt >= 0.01) {
      // Tilted: back-to-front painter sort.
      for (let i = 0; i < els.length; i++) {
        if (els[i].type === 'room')
          drawElement(env, ctx, els[i], {
            selected: i === st.selectedElIdx,
            idx: i,
            els,
          });
      }
      // v495: full wall segment list (perimeter + clipped interior), each
      // split at its crossings; pieces drawn whole and depth-sorted.
      const allWallSegs: Array<{ seg: El; idx: number }> = [];
      for (const pw of perimeterWalls) allWallSegs.push({ seg: pw, idx: -1 });
      for (let i = 0; i < els.length; i++) {
        if (els[i].type !== 'wall') continue;
        for (const seg of wallSegsRender(env, els[i]))
          allWallSegs.push({ seg, idx: i });
      }
      const allWallList = allWallSegs.map((x) => x.seg);
      const others: Array<{ el: El; idx: number; d: number; key: number }> = [];
      for (const ws of allWallSegs) {
        for (const piece of splitWallAtCrossings(ws.seg, allWallList)) {
          others.push({
            el: piece,
            idx: ws.idx,
            d: elementIsoDepth(env, piece),
            key: isoModelKey(piece),
          });
        }
      }
      for (let i = 0; i < els.length; i++) {
        if (els[i].type === 'room' || els[i].type === 'wall') continue;
        others.push({
          el: els[i],
          idx: i,
          d: elementIsoDepth(env, els[i]),
          key: isoModelKey(els[i]),
        });
      }
      // v495: clear depth ordering wins; within ~0.75px fall back to the
      // fixed model-space key so near-coplanar pieces don't flicker.
      others.sort((a, b) => {
        const dd = a.d - b.d;
        if (Math.abs(dd) > 0.75) return dd;
        return a.key - b.key;
      });
      for (const o of others) {
        if (o.el.type === 'wall') {
          drawElement(env, ctx, o.el, {
            selected: o.idx === st.selectedElIdx && o.idx >= 0,
            idx: o.idx,
            els,
            stage: 'body',
          });
        } else {
          drawElement(env, ctx, o.el, {
            selected: o.idx === st.selectedElIdx,
            idx: o.idx,
            els,
          });
        }
      }
    } else {
      // Flat top-down: rooms first, then the walls.
      for (let i = 0; i < els.length; i++) {
        if (els[i].type === 'room')
          drawElement(env, ctx, els[i], {
            selected: i === st.selectedElIdx,
            idx: i,
            els,
          });
      }
      for (const pw of perimeterWalls) {
        drawElement(env, ctx, pw, { selected: false, stage: 'top' });
      }
      for (let i = 0; i < els.length; i++) {
        if (els[i].type === 'room') continue;
        if (els[i].type === 'wall') {
          for (const seg of wallSegsRender(env, els[i])) {
            drawElement(env, ctx, seg, {
              selected: i === st.selectedElIdx,
              idx: i,
              els,
              stage: 'top',
            });
          }
        } else {
          drawElement(env, ctx, els[i], {
            selected: i === st.selectedElIdx,
            idx: i,
            els,
          });
        }
      }
    }
    st.wallEndpointMap = null;
  }

  // v495: live drag preview for door / stairs (drag-out shape).
  // planDragStart's draft fields (kind/mx/my/curMx/curMy) are stamped
  // loosely by the interaction module (contract only declares cx/cy).
  const dragS = st.planDragStart as unknown as {
    kind?: string;
    mx: number;
    my: number;
    curMx: number;
    curMy: number;
  } | null;
  if (dragS && dragS.kind) {
    const s = dragS;
    if (s.kind === 'door') {
      const dx = s.curMx - s.mx,
        dy = s.curMy - s.my;
      const dragDist = Math.hypot(dx, dy);
      // v495: preview matches the commit formula exactly.
      const r = Math.max(0.4, Math.min(3, dragDist));
      const rot = dragDist > 0.05 ? Math.atan2(dy, dx) : 0;
      const N = 16;
      const hinge = project(env, s.mx, s.my, 0);
      const pts: Pt[] = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const ang = rot - (t * Math.PI) / 2;
        pts.push(
          project(env, s.mx + r * Math.cos(ang), s.my + r * Math.sin(ang), 0)
        );
      }
      ctx.save();
      ctx.strokeStyle = '#FFD60A';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(hinge.x, hinge.y);
      ctx.lineTo(pts[0].x, pts[0].y);
      ctx.stroke();
      ctx.restore();
    } else if (s.kind === 'stairs') {
      const a = project(env, s.mx, s.my, 0);
      const b = project(env, s.curMx, s.my, 0);
      const c = project(env, s.curMx, s.curMy, 0);
      const d = project(env, s.mx, s.curMy, 0);
      ctx.save();
      ctx.strokeStyle = '#FFD60A';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(c.x, c.y);
      ctx.lineTo(d.x, d.y);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }
  }

  // v495: Shape Builder — fill the wall-bounded cell under the cursor.
  if (
    effectiveTool(st) === 'room' &&
    st.hoveredCellRing &&
    st.hoveredCellRing.length >= 3
  ) {
    ctx.save();
    ctx.beginPath();
    const h0 = modelToCanvas(
      env,
      st.hoveredCellRing[0][0],
      st.hoveredCellRing[0][1]
    );
    ctx.moveTo(h0.x, h0.y);
    for (let i = 1; i < st.hoveredCellRing.length; i++) {
      const hp = modelToCanvas(
        env,
        st.hoveredCellRing[i][0],
        st.hoveredCellRing[i][1]
      );
      ctx.lineTo(hp.x, hp.y);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(61, 117, 244, 0.22)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(61, 117, 244, 0.95)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  // v495: room polygon being drawn — solid committed lines, dashed preview.
  if (effectiveTool(st) === 'room' && st.roomDraftPoints.length > 0) {
    ctx.strokeStyle = '#FFD60A';
    ctx.fillStyle = 'rgba(255, 214, 10, 0.10)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    const p0 = modelToCanvas(
      env,
      st.roomDraftPoints[0][0],
      st.roomDraftPoints[0][1]
    );
    ctx.moveTo(p0.x, p0.y);
    for (let i = 1; i < st.roomDraftPoints.length; i++) {
      const pi = modelToCanvas(
        env,
        st.roomDraftPoints[i][0],
        st.roomDraftPoints[i][1]
      );
      ctx.lineTo(pi.x, pi.y);
    }
    if (st.planHoverModel) {
      const ph = modelToCanvas(env, st.planHoverModel.x, st.planHoverModel.y);
      ctx.stroke(); // commit solid first
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      const last = modelToCanvas(
        env,
        st.roomDraftPoints[st.roomDraftPoints.length - 1][0],
        st.roomDraftPoints[st.roomDraftPoints.length - 1][1]
      );
      ctx.moveTo(last.x, last.y);
      ctx.lineTo(ph.x, ph.y);
      if (st.roomDraftPoints.length >= 2) {
        ctx.moveTo(ph.x, ph.y);
        ctx.lineTo(p0.x, p0.y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.stroke();
    }
    for (const pt of st.roomDraftPoints) {
      const cv = modelToCanvas(env, pt[0], pt[1]);
      ctx.beginPath();
      ctx.arc(cv.x, cv.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#FFD60A';
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  // v495: small dark pill with text, centred at canvas (px,py).
  const _drawPill = (px: number, py: number, text: string, fg: string) => {
    ctx.font = '600 13px "DM Sans","IBM Plex Sans Arabic",system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(text).width;
    const rx = px - tw / 2 - 9,
      ry = py - 12,
      rw = tw + 18,
      rh = 24;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(rx, ry, rw, rh, 7);
    else ctx.rect(rx, ry, rw, rh);
    ctx.fillStyle = 'rgba(13,18,28,0.88)';
    ctx.fill();
    ctx.fillStyle = fg;
    ctx.fillText(text, px, py);
  };

  // v495: area-measure tool — picked polygon, live area + perimeter.
  if (effectiveTool(st) === 'measure' && st.measurePoints.length > 0) {
    const TEAL = '#14B8A6',
      TEAL_L = '#5EEAD4';
    ctx.save();
    ctx.strokeStyle = TEAL;
    ctx.fillStyle = 'rgba(20, 184, 166, 0.14)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    const q0 = modelToCanvas(
      env,
      st.measurePoints[0][0],
      st.measurePoints[0][1]
    );
    ctx.moveTo(q0.x, q0.y);
    for (let i = 1; i < st.measurePoints.length; i++) {
      const qi = modelToCanvas(
        env,
        st.measurePoints[i][0],
        st.measurePoints[i][1]
      );
      ctx.lineTo(qi.x, qi.y);
    }
    if (st.measureDone) {
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.stroke();
      if (st.planHoverModel) {
        const ph = modelToCanvas(env, st.planHoverModel.x, st.planHoverModel.y);
        const last = modelToCanvas(
          env,
          st.measurePoints[st.measurePoints.length - 1][0],
          st.measurePoints[st.measurePoints.length - 1][1]
        );
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(last.x, last.y);
        ctx.lineTo(ph.x, ph.y);
        if (st.measurePoints.length >= 2) {
          ctx.moveTo(ph.x, ph.y);
          ctx.lineTo(q0.x, q0.y);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    for (const pt of st.measurePoints) {
      const cv = modelToCanvas(env, pt[0], pt[1]);
      ctx.beginPath();
      ctx.arc(cv.x, cv.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = TEAL_L;
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();
    if (st.measurePoints.length >= 3) {
      const area = Math.abs(signedArea(st.measurePoints));
      let peri = 0;
      for (let i = 0; i < st.measurePoints.length; i++) {
        const j = (i + 1) % st.measurePoints.length;
        peri += Math.hypot(
          st.measurePoints[j][0] - st.measurePoints[i][0],
          st.measurePoints[j][1] - st.measurePoints[i][1]
        );
      }
      const c = interiorPoint(st.measurePoints);
      const cc = modelToCanvas(env, c[0], c[1]);
      _drawPill(cc.x, cc.y - 13, area.toFixed(1) + ' m²', '#5EEAD4');
      _drawPill(
        cc.x,
        cc.y + 13,
        'P ' + peri.toFixed(1) + ' m',
        'rgba(255,255,255,0.9)'
      );
    }
  }

  // v495: selected wall length pill (Select tool / Direct's picked wall).
  if (env.gId) {
    const _selEls = asEls(env.els());
    let _selW: El | null = null;
    if (st.activeTool === 'select' && st.selectedElIdx >= 0) {
      const e = _selEls[st.selectedElIdx];
      if (e && e.type === 'wall') _selW = e;
    } else if (st.activeTool === 'direct' && st.lastSelectedVertex) {
      const e = _selEls[st.lastSelectedVertex.elIdx];
      if (e && e.type === 'wall') _selW = e;
    }
    if (_selW) {
      const mid = modelToCanvas(
        env,
        ((_selW.x1 as number) + (_selW.x2 as number)) / 2,
        ((_selW.y1 as number) + (_selW.y2 as number)) / 2
      );
      _drawPill(
        mid.x,
        mid.y,
        wallLength(_selW as never).toFixed(2) + ' m',
        '#FFD60A'
      );
    }
  }

  // v495: door placement preview — the opening span + its length.
  if (effectiveTool(st) === 'door' && st.doorDraft) {
    const d = st.doorDraft;
    if (d.len >= 0.5) {
      const p0 = modelToCanvas(
        env,
        d.ax + d.ux * d.startT,
        d.ay + d.uy * d.startT
      );
      const p1 = modelToCanvas(env, d.ax + d.ux * d.endT, d.ay + d.uy * d.endT);
      ctx.save();
      ctx.strokeStyle = 'rgba(150, 185, 255, 0.98)';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
      ctx.restore();
      const mid = modelToCanvas(
        env,
        d.ax + (d.ux * (d.startT + d.endT)) / 2,
        d.ay + (d.uy * (d.startT + d.endT)) / 2
      );
      _drawPill(
        mid.x,
        mid.y - 14,
        String(d.len).replace(/\.0$/, '') + ' m',
        '#BFD3FF'
      );
    } else {
      const p0 = modelToCanvas(
        env,
        d.ax + d.ux * d.startT,
        d.ay + d.uy * d.startT
      );
      ctx.save();
      ctx.beginPath();
      ctx.arc(p0.x, p0.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#BFD3FF';
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }
  }

  // v495/v693: Direct Selection (A) — anchors + wall control arms.
  // Never for a selected camera (a point with no editable vertices).
  let _selIsCamera = false;
  try {
    if (env.gId && st.selectedElIdx >= 0) {
      const _se = asEls(env.els())[st.selectedElIdx];
      _selIsCamera = !!(_se && _se.type === 'camera');
    }
  } catch {
    /* keep false */
  }
  const showDirectAids =
    (st.activeTool === 'direct' || (st.cmdHeld && st.selectedElIdx >= 0)) &&
    !_selIsCamera;
  if (showDirectAids && env.gId) {
    const els = asEls(env.els());
    const dotSize = 4;
    const sel = st.lastSelectedVertex;
    const isSel = (elIdx: number, kind: string, vertIdx: number) =>
      !!sel &&
      sel.elIdx === elIdx &&
      sel.kind === kind &&
      sel.vertIdx === vertIdx;

    for (let i = 0; i < els.length; i++) {
      const el = els[i];
      const dots: Array<{ cv: Pt; selected: boolean }> = [];
      if (el.type === 'room' && el.ring) {
        for (let v = 0; v < el.ring.length; v++) {
          dots.push({
            cv: modelToCanvas(env, el.ring[v][0], el.ring[v][1]),
            selected: isSel(i, 'room', v),
          });
        }
      } else if (el.type === 'wall' || el.type === 'stairs') {
        dots.push({
          cv: modelToCanvas(env, el.x1 as number, el.y1 as number),
          selected: isSel(i, el.type + '-a', 0),
        });
        dots.push({
          cv: modelToCanvas(env, el.x2 as number, el.y2 as number),
          selected: isSel(i, el.type + '-b', 0),
        });
      } else if (el.type === 'door' || el.type === 'camera') {
        dots.push({
          cv: modelToCanvas(env, el.x as number, el.y as number),
          selected: isSel(i, el.type as string, 0),
        });
      }
      for (const d of dots) {
        if (d.selected) {
          ctx.fillStyle = '#FFD60A';
          ctx.strokeStyle = '#0a0c12';
        } else {
          ctx.fillStyle = '#fff';
          ctx.strokeStyle = '#FFD60A';
        }
        ctx.lineWidth = 1.5;
        ctx.fillRect(
          d.cv.x - dotSize,
          d.cv.y - dotSize,
          dotSize * 2,
          dotSize * 2
        );
        ctx.strokeRect(
          d.cv.x - dotSize,
          d.cv.y - dotSize,
          dotSize * 2,
          dotSize * 2
        );
      }
    }

    // v495: every wall's control arms in Direct mode.
    for (let i = 0; i < els.length; i++) {
      const el = els[i];
      if (el.type !== 'wall') continue;
      const a = modelToCanvas(env, el.x1 as number, el.y1 as number);
      const b = modelToCanvas(env, el.x2 as number, el.y2 as number);
      if (el.c1x != null) {
        const hh = modelToCanvas(env, el.c1x, el.c1y as number);
        const isHandleSelected =
          !!sel && sel.elIdx === i && sel.kind === 'wall-c1';
        ctx.strokeStyle = 'rgba(122,175,255,0.7)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(hh.x, hh.y);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(hh.x, hh.y, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = isHandleSelected ? '#FFD60A' : '#7AAFFF';
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      if (el.c2x != null) {
        const hh = modelToCanvas(env, el.c2x, el.c2y as number);
        const isHandleSelected =
          !!sel && sel.elIdx === i && sel.kind === 'wall-c2';
        ctx.strokeStyle = 'rgba(122,175,255,0.7)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(hh.x, hh.y);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(hh.x, hh.y, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = isHandleSelected ? '#FFD60A' : '#7AAFFF';
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }

  // v495: Wall Pen — Illustrator-style rendering.
  // wallPenLast.outX/outY and wallPenDrag.anchorMx/anchorMy/dragged are
  // stamped loosely by the interaction module (contract declares subsets).
  if (effectiveTool(st) === 'wall') {
    const penLast = st.wallPenLast as unknown as {
      x: number;
      y: number;
      outX?: number | null;
      outY?: number;
    } | null;
    const penDrag = st.wallPenDrag as unknown as {
      anchorMx?: number;
      anchorMy?: number;
      mx: number;
      my: number;
      handleMx: number;
      handleMy: number;
      dragged?: boolean;
    } | null;
    // Persistent: dot at the last committed anchor, plus its OUT arm.
    if (penLast) {
      const a = modelToCanvas(env, penLast.x, penLast.y);
      ctx.beginPath();
      ctx.arc(a.x, a.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#FFD60A';
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 1;
      ctx.stroke();
      if (penLast.outX != null) {
        const hh = modelToCanvas(env, penLast.outX, penLast.outY as number);
        ctx.strokeStyle = '#7AAFFF';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(hh.x, hh.y);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(hh.x, hh.y, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = '#7AAFFF';
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
    // Live drag — the anchor being placed + its symmetric arms.
    if (penDrag) {
      const anchorMx = penDrag.anchorMx != null ? penDrag.anchorMx : penDrag.mx;
      const anchorMy = penDrag.anchorMy != null ? penDrag.anchorMy : penDrag.my;
      const a = modelToCanvas(env, anchorMx, anchorMy);
      if (penDrag.dragged) {
        const out = modelToCanvas(env, penDrag.handleMx, penDrag.handleMy);
        const inH = mirror(
          penDrag.handleMx,
          penDrag.handleMy,
          anchorMx,
          anchorMy
        );
        const inC = modelToCanvas(env, inH.x, inH.y);
        ctx.strokeStyle = '#7AAFFF';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(inC.x, inC.y);
        ctx.lineTo(a.x, a.y);
        ctx.lineTo(out.x, out.y);
        ctx.stroke();
        for (const c of [inC, out]) {
          ctx.beginPath();
          ctx.arc(c.x, c.y, 3.5, 0, Math.PI * 2);
          ctx.fillStyle = '#7AAFFF';
          ctx.fill();
          ctx.strokeStyle = 'rgba(0,0,0,0.6)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        // Live bezier preview from the previous anchor using both handles.
        if (penLast) {
          const p = modelToCanvas(env, penLast.x, penLast.y);
          const c1 =
            penLast.outX != null
              ? modelToCanvas(env, penLast.outX, penLast.outY as number)
              : null;
          ctx.strokeStyle = '#FFD60A';
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          if (c1) {
            ctx.bezierCurveTo(c1.x, c1.y, inC.x, inC.y, a.x, a.y);
          } else {
            ctx.quadraticCurveTo(inC.x, inC.y, a.x, a.y);
          }
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      // Anchor dot (filled)
      ctx.beginPath();
      ctx.arc(a.x, a.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#FFD60A';
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 1;
      ctx.stroke();
    } else if (penLast && st.planHoverModel) {
      // Hover preview — clipped to the footprint for the straight case.
      if (penLast.outX != null) {
        const a = modelToCanvas(env, penLast.x, penLast.y);
        const b = modelToCanvas(env, st.planHoverModel.x, st.planHoverModel.y);
        const c1 = modelToCanvas(env, penLast.outX, penLast.outY as number);
        ctx.strokeStyle = '#FFD60A';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(c1.x, c1.y, b.x, b.y);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        const segs = clipWallToFootprint(env, {
          type: 'wall',
          x1: penLast.x,
          y1: penLast.y,
          x2: st.planHoverModel.x,
          y2: st.planHoverModel.y,
        });
        ctx.strokeStyle = '#FFD60A';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        for (const seg of segs) {
          const a = modelToCanvas(env, seg.x1 as number, seg.y1 as number);
          const b = modelToCanvas(env, seg.x2 as number, seg.y2 as number);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
        ctx.setLineDash([]);
      }
    }
  }

  // v495: Selection bounding box + transform handles (Select tool only).
  if (effectiveTool(st) === 'select' && st.selectedElIdx >= 0 && env.gId) {
    const els = asEls(env.els());
    const el = els[st.selectedElIdx];
    if (el) {
      // v691/v697: a selected camera shows ONLY a highlight ring hugging
      // the badge — no bbox, no scale/rotate handles.
      if (el.type === 'camera') {
        const c = badgeScreenPos(env, el as unknown as PlanElement);
        // v696: the badge is a 0.8 m world-space sprite.
        const badgePxHalf = 0.8 * 0.5 * st.planScale;
        const ringR = Math.max(10, badgePxHalf + 4);
        ctx.save();
        ctx.beginPath();
        ctx.arc(c.x, c.y, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = '#FFD60A';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      } else {
        const handles = transformHandlesFor(env, el);
        if (handles.length) {
          // v495: outline from the handle positions (tracks min-size expansion).
          const nwH = handles.find((hh) => hh.key === 'nw') as TransformHandle;
          const neH = handles.find((hh) => hh.key === 'ne') as TransformHandle;
          const seH = handles.find((hh) => hh.key === 'se') as TransformHandle;
          const swH = handles.find((hh) => hh.key === 'sw') as TransformHandle;
          ctx.strokeStyle = '#FFD60A';
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(nwH.cx, nwH.cy);
          ctx.lineTo(neH.cx, neH.cy);
          ctx.lineTo(seH.cx, seH.cy);
          ctx.lineTo(swH.cx, swH.cy);
          ctx.closePath();
          ctx.stroke();
          ctx.setLineDash([]);
          // Rotate handle stem
          const nC = handles.find((hh) => hh.key === 'n');
          const rotC = handles.find((hh) => hh.key === 'rot');
          if (nC && rotC) {
            ctx.strokeStyle = 'rgba(255,214,10,0.6)';
            ctx.beginPath();
            ctx.moveTo(nC.cx, nC.cy);
            ctx.lineTo(rotC.cx, rotC.cy);
            ctx.stroke();
          }
          // Handles — square for scale, circle for rotate (v495: bigger).
          for (const hh of handles) {
            if (hh.key === 'rot') {
              ctx.beginPath();
              ctx.arc(hh.cx, hh.cy, 8, 0, Math.PI * 2);
              ctx.fillStyle = '#FFD60A';
              ctx.fill();
              ctx.strokeStyle = '#0a0c12';
              ctx.lineWidth = 2;
              ctx.stroke();
              // Inner curve glyph so it reads as "rotate"
              ctx.beginPath();
              ctx.arc(hh.cx, hh.cy, 3.5, -Math.PI * 0.75, Math.PI * 0.25);
              ctx.strokeStyle = '#0a0c12';
              ctx.lineWidth = 1.5;
              ctx.stroke();
            } else {
              ctx.fillStyle = '#fff';
              ctx.strokeStyle = '#FFD60A';
              ctx.lineWidth = 1.5;
              ctx.fillRect(hh.cx - 4, hh.cy - 4, 8, 8);
              ctx.strokeRect(hh.cx - 4, hh.cy - 4, 8, 8);
            }
          }
          // v495: small curved-arrow hint outside each corner (rotate there too).
          const cornerSet = ['nw', 'ne', 'se', 'sw'];
          const nwHi = handles.find((hh) => hh.key === 'nw');
          const seHi = handles.find((hh) => hh.key === 'se');
          if (nwHi && seHi) {
            const bbCx = (nwHi.cx + seHi.cx) / 2,
              bbCy = (nwHi.cy + seHi.cy) / 2;
            for (const k of cornerSet) {
              const c = handles.find((hh) => hh.key === k);
              if (!c) continue;
              // ~18 px outward along the corner-from-centre vector.
              const vx = c.cx - bbCx,
                vy = c.cy - bbCy;
              const vlen = Math.hypot(vx, vy) || 1;
              const ux = vx / vlen,
                uy = vy / vlen;
              const ix = c.cx + ux * 18,
                iy = c.cy + uy * 18;
              ctx.strokeStyle = 'rgba(255,214,10,0.85)';
              ctx.lineWidth = 1.5;
              ctx.beginPath();
              ctx.arc(ix, iy, 5, Math.PI * 0.15, Math.PI * 1.85);
              ctx.stroke();
              // tiny arrow head at the open end
              const aAng = Math.PI * 1.85;
              const hx = ix + Math.cos(aAng) * 5,
                hy = iy + Math.sin(aAng) * 5;
              ctx.beginPath();
              ctx.moveTo(hx, hy);
              ctx.lineTo(
                hx + Math.cos(aAng + Math.PI / 2) * 3,
                hy + Math.sin(aAng + Math.PI / 2) * 3
              );
              ctx.moveTo(hx, hy);
              ctx.lineTo(hx + Math.cos(aAng) * 3, hy + Math.sin(aAng) * 3);
              ctx.stroke();
            }
          }
        }
      }
    }
  }

  // v495: Illustrator-style merge indicator — hollow white ring + dot on
  // the vertex the dragged anchor will weld to.
  if (st.mergeTarget && st.grabbedVertex) {
    const c = modelToCanvas(env, st.mergeTarget.x, st.mergeTarget.y);
    ctx.save();
    ctx.beginPath();
    ctx.arc(c.x, c.y, 8.5, 0, Math.PI * 2);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(c.x, c.y, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();
  }
  // v495: same ring while the wall pen hovers a weld target.
  if (st.penSnap && effectiveTool(st) === 'wall' && !st.wallPenDrag) {
    const c = modelToCanvas(env, st.penSnap.x, st.penSnap.y);
    ctx.save();
    ctx.beginPath();
    ctx.arc(c.x, c.y, 8.5, 0, Math.PI * 2);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(c.x, c.y, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();
  }

  // v495: Cut tool indicator — pink perpendicular tick across the wall.
  if (st.cutHover && effectiveTool(st) === 'cut' && env.gId) {
    const elsC = asEls(env.els());
    const cw = elsC[st.cutHover.elIdx];
    if (cw && cw.type === 'wall') {
      const dx = (cw.x2 as number) - (cw.x1 as number),
        dy = (cw.y2 as number) - (cw.y1 as number);
      const L = Math.hypot(dx, dy) || 1;
      const px = -dy / L,
        py = dx / L; // unit perpendicular
      const r = WALL_THICKNESS_2D_M * 0.95;
      const a = modelToCanvas(
        env,
        st.cutHover.x + px * r,
        st.cutHover.y + py * r
      );
      const b = modelToCanvas(
        env,
        st.cutHover.x - px * r,
        st.cutHover.y - py * r
      );
      const c = modelToCanvas(env, st.cutHover.x, st.cutHover.y);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#F20F66';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(c.x, c.y, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#F20F66';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#fff';
      ctx.stroke();
      ctx.restore();
    }
  }

  // TODO-3b2: legacy v590 drew the camera-being-placed preview from
  // _planPromptDraft here (drawElement with selected:true). The prompt
  // flow lands with env.openPrompt in 3b2 — no draft accessor in 3b1.

  ctx.restore();

  // (legacy tail: _planLiveSync() live-stream popover + the _p3dMode
  //  build/sync/render — both out of scope for the 2.5D module; the
  //  popover is a controller overlay, p3d integrates later.)
}

/* ── mini footprint (3304–3477) ──────────────────────────────────────── */

// The inset top-down overview. The component hosts the small canvas and
// passes it in; legacy's DOM lookups (#bld3d-mini-footprint-canvas, the
// empty-state element, the floor-letter title) are the component's job.
export function renderMiniFootprint(
  env: PlanEnv,
  miniCanvas: HTMLCanvasElement
): void {
  if (!miniCanvas) return;

  // Resize canvas to its CSS box, with devicePixelRatio for crisp lines.
  const rect = miniCanvas.getBoundingClientRect();
  if (rect.width < 4 || rect.height < 4) {
    // Card hidden or not laid out yet — try again on the next frame.
    requestAnimationFrame(() => renderMiniFootprint(env, miniCanvas));
    return;
  }
  const dpr = window.devicePixelRatio || 1;
  miniCanvas.width = Math.round(rect.width * dpr);
  miniCanvas.height = Math.round(rect.height * dpr);
  const ctx = miniCanvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, rect.width, rect.height);

  // Polygons that intersect this floor's vertical band (env pre-filters).
  const polys = env.floorPolys();
  if (!polys.length) return; // legacy showed "No parts at this height"

  // Bounding box of the visible polygons.
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  for (const p of polys) {
    for (const pt of p.ring || []) {
      if (pt[0] < minX) minX = pt[0];
      if (pt[0] > maxX) maxX = pt[0];
      if (pt[1] < minY) minY = pt[1];
      if (pt[1] > maxY) maxY = pt[1];
    }
  }
  const w = Math.max(1, maxX - minX);
  const h = Math.max(1, maxY - minY);
  const pad = 12;
  const scale = Math.min(
    (rect.width - pad * 2) / w,
    (rect.height - pad * 2) / h
  );
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  const cx = rect.width / 2;
  const cy = rect.height / 2;
  // Y flipped so North reads as up on screen.
  const X = (x: number) => cx + (x - midX) * scale;
  const Y = (y: number) => cy - (y - midY) * scale;

  // Faint grid under the outline.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.lineWidth = 0.5;
  const step = 20; // 20px grid
  for (let gx = cx % step; gx < rect.width; gx += step) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, rect.height);
    ctx.stroke();
  }
  for (let gy = cy % step; gy < rect.height; gy += step) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(rect.width, gy);
    ctx.stroke();
  }

  // Polygons: soft gold fill + bright gold outline.
  ctx.fillStyle = 'rgba(255, 214, 10, 0.15)';
  ctx.strokeStyle = 'rgba(255, 214, 10, 0.90)';
  ctx.lineWidth = 1.25;
  ctx.lineJoin = 'round';
  for (const p of polys) {
    if (!p.ring || !p.ring.length) continue;
    ctx.beginPath();
    ctx.moveTo(X(p.ring[0][0]), Y(p.ring[0][1]));
    for (let i = 1; i < p.ring.length; i++) {
      ctx.lineTo(X(p.ring[i][0]), Y(p.ring[i][1]));
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // v495: overlay every plan element for the CURRENT floor.
  if (env.gId) {
    const els = asEls(env.els());
    // 1) walls (thin grey lines, under everything else)
    ctx.lineCap = 'round';
    for (const el of els) {
      if (el.type === 'wall') {
        ctx.beginPath();
        ctx.moveTo(X(el.x1 as number), Y(el.y1 as number));
        ctx.lineTo(X(el.x2 as number), Y(el.y2 as number));
        ctx.strokeStyle = 'rgba(229,231,235,0.6)';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
    }
    // 2) stairs
    for (const el of els) {
      if (el.type === 'stairs') {
        const ax = X(el.x1 as number),
          ay = Y(el.y1 as number);
        const bx = X(el.x2 as number),
          by = Y(el.y2 as number);
        const x = Math.min(ax, bx),
          y = Math.min(ay, by);
        const ww = Math.abs(bx - ax),
          hh = Math.abs(by - ay);
        ctx.strokeStyle = 'rgba(245,158,11,0.65)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x, y, ww, hh);
      }
    }
    // 3) doors
    for (const el of els) {
      if (el.type === 'door') {
        ctx.beginPath();
        ctx.arc(X(el.x as number), Y(el.y as number), 4, 0, Math.PI * 2);
        ctx.fillStyle = '#10B981';
        ctx.fill();
      }
    }
    // 4) rooms (per-room colour polygons)
    for (const el of els) {
      if (el.type === 'room' && el.ring && el.ring.length >= 3) {
        const [r, g, b] = roomRGB(el);
        ctx.beginPath();
        ctx.moveTo(X(el.ring[0][0]), Y(el.ring[0][1]));
        for (let i = 1; i < el.ring.length; i++) {
          ctx.lineTo(X(el.ring[i][0]), Y(el.ring[i][1]));
        }
        ctx.closePath();
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.35)`;
        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 1.0)`;
        ctx.lineWidth = 1;
        ctx.fill();
        ctx.stroke();
      }
    }
    // 5) cameras (on top of everything)
    for (const el of els) {
      if (el.type === 'camera') {
        const cx2 = X(el.x as number),
          cy2 = Y(el.y as number);
        const rot = (((el.rotation || 0) - 90) * Math.PI) / 180;
        const fov = ((el.fov || 90) * Math.PI) / 180;
        const range = (el.range || 8) * scale;
        ctx.beginPath();
        ctx.moveTo(cx2, cy2);
        // legacy quirk kept verbatim: mini view negates rot (Y-flip space)
        ctx.arc(cx2, cy2, range, -rot - fov / 2, -rot + fov / 2);
        ctx.closePath();
        ctx.fillStyle = 'rgba(94, 227, 165, 0.30)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(94, 227, 165, 0.75)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx2, cy2, 3, 0, Math.PI * 2);
        ctx.fillStyle = '#5EE3A5';
        ctx.fill();
      }
    }
  }
}
