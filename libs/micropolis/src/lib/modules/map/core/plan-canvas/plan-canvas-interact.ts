// libs/micropolis/.../plan-canvas/plan-canvas-interact.ts
// INTERACTION layer of the 2.5D plan-canvas editor — checkpoint 3b.
// Near-verbatim port of dash-building3d.js ~6031–6060 (door hit),
// 6359–6376 (cell occupancy), 6378–7003 (attachPlanHandlers wiring),
// 7005–7551 (hit-tests / drags / transforms), 7574–7699 (undo/redo,
// effective tool, cursors), 7703–7950 (keyboard), 7954–8036
// (_activateTool, _mirror, _furnDims, _hitTestElement, pointToSeg).
// All state through PlanEnv; _p3dMode treated as false (pure 2.5D here).
import {
  PlanEnv,
  PlanCanvasState,
  TILT_MAX,
  UNDO_LIMIT,
} from './plan-canvas-state';
import { PlanElement } from '../../../camera-wizard/core/models/camera.model';
import {
  closestOnSeg,
  pointInRing,
  doorSnapLen,
  buildPerimeterWallsFor,
} from '../plan-geometry';
import {
  canvasToModel,
  modelToCanvas,
  project,
  zoomAt,
  zoomCenter,
  fitPlan,
} from './plan-canvas-render';

/* Loose element view — legacy reads untyped fields off plan elements. */
interface ElX {
  type?: string;
  x?: number;
  y?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  c1x?: number | null;
  c1y?: number | null;
  c2x?: number | null;
  c2y?: number | null;
  ring?: number[][];
  rot?: number;
  rotation?: number;
  radius?: number;
  sub?: string;
  sw?: number;
  ang?: number;
  k?: string;
  height?: number;
  [key: string]: unknown;
}
const EL = (e: PlanElement): ElX => e as unknown as ElX;
const ELS = (env: PlanEnv): ElX[] => env.els() as unknown as ElX[];

/* Contract-narrow fields carry extra legacy members — extended shapes. */
type ViewRotDragX = {
  sx: number;
  sy: number;
  startYaw: number;
  startTilt: number;
  pivotMx: number;
  pivotMy: number;
  pivotCanvasX: number;
  pivotCanvasY: number;
};
type WallPenLastX = {
  x: number;
  y: number;
  outX: number | null;
  outY: number | null;
};
type WallPenDragX = {
  mx: number; // legacy anchorMx
  my: number; // legacy anchorMy
  handleMx: number;
  handleMy: number;
  dragged: boolean;
};
type MergeTargetX = {
  x: number;
  y: number;
  splitWall: { elIdx: number } | null;
};
type PlanDragStartX = {
  cx: number; // legacy mx (start point, model space)
  cy: number; // legacy my
  curMx: number;
  curMy: number;
  kind: string;
};
type VertexRef = { elIdx: number; kind: string; vertIdx: number };

/* v495: live scale/rotate drag — legacy module var `_transform`.
 * Not in the shared contract, so kept module-side keyed per state. */
interface TransformDrag {
  mode: 'scale' | 'rotate';
  handle: string;
  pivot: { x: number; y: number };
  snapshot: ElX;
  startAngle: number;
  startVec: { x: number; y: number } | null;
}
const _scratch = new WeakMap<
  PlanCanvasState,
  { transform: TransformDrag | null }
>();
function scr(st: PlanCanvasState): { transform: TransformDrag | null } {
  let s = _scratch.get(st);
  if (!s) {
    s = { transform: null };
    _scratch.set(st, s);
  }
  return s;
}

/* ── v495 cursors (legacy 7675–7678, verbatim data URIs) ─────────────── */
const _CURSOR_DIRECT =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='20' height='20'><path d='M3 1 L3 15 L7 12 L10 19 L13 18 L11 12 L17 12 Z' fill='white' stroke='black' stroke-width='1' stroke-linejoin='round'/></svg>\") 3 1, default";
const _CURSOR_SELECT =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='20' height='20'><path d='M3 1 L3 15 L7 12 L10 19 L13 18 L11 12 L17 12 Z' fill='black' stroke='white' stroke-width='1' stroke-linejoin='round'/></svg>\") 3 1, default";
const _CURSOR_ROTATE =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='-12 -12 24 24'><g fill='white' stroke='black' stroke-width='1.5' stroke-linejoin='round' stroke-linecap='round'><path d='M -7 -3 A 7 7 0 0 1 3 -7 L 1 -10 L 7 -7 L 4 -1 L 3 -4 A 4 4 0 0 0 -4 -2 Z'/><path d='M 7 3 A 7 7 0 0 1 -3 7 L -1 10 L -7 7 L -4 1 L -3 4 A 4 4 0 0 0 4 2 Z'/></g></svg>\") 12 12, alias";

/* ── selection setter (fires the controller hook on change) ──────────── */
function setSel(env: PlanEnv, idx: number): void {
  if (env.st.selectedElIdx === idx) return;
  env.st.selectedElIdx = idx;
  env.onSelectionChange?.(idx);
}

/* ── effective tool (legacy _effectiveTool, v495) ────────────────────── */
export function effectiveTool(env: PlanEnv): string {
  const st = env.st;
  if (st.cmdHeld && (st.selectedElIdx >= 0 || st.lastSelectedVertex)) {
    return 'direct';
  }
  return st.activeTool;
}

/* ── cursor by tool + transient modifiers (legacy _updateCursor) ─────── */
function updateCursor(env: PlanEnv): void {
  const st = env.st;
  if (st.planHandMode) {
    env.canvas.style.cursor = st.planPanLastCx !== null ? 'grabbing' : 'grab';
    return;
  }
  const t = effectiveTool(env);
  let c = 'default';
  if (t === 'select') c = _CURSOR_SELECT;
  else if (t === 'direct') c = _CURSOR_DIRECT;
  else if (t === 'wall') c = 'crosshair';
  else if (t === 'door') c = 'crosshair';
  else if (t === 'stairs') c = 'crosshair';
  else if (t === 'room') c = 'crosshair';
  else if (t === 'camera') c = 'crosshair';
  else if (t === 'furniture') c = 'crosshair';
  else if (t === 'cut') c = 'crosshair';
  else if (t === 'measure') c = 'crosshair';
  else if (t === 'erase') c = 'not-allowed';
  env.canvas.style.cursor = c;
}

/* ── undo / redo (legacy 7594–7661, v495) ────────────────────────────── */
function deepCopyEls(els: PlanElement[]): PlanElement[] {
  // JSON works because all element types are plain data.
  return JSON.parse(JSON.stringify(els)) as PlanElement[];
}

function snapshotElements(env: PlanEnv, floor?: number): PlanElement[] {
  return deepCopyEls(env.els(floor));
}

// Push BEFORE the mutation so undo restores the pre-mutation state.
// Clears redo — any new edit invalidates the redo history.
export function pushUndo(env: PlanEnv): void {
  const st = env.st;
  st.undoStack.push({
    gId: env.gId,
    floor: env.selectedFloor(),
    snapshot: snapshotElements(env),
  });
  if (st.undoStack.length > UNDO_LIMIT) st.undoStack.shift();
  st.redoStack = [];
}

function clearDragsAfterHistory(env: PlanEnv): void {
  const st = env.st;
  st.grabbedVertex = null;
  st.movingElement = null;
  scr(st).transform = null;
  st.wallPenDrag = null;
  st.planDragStart = null;
  st.lastSelectedVertex = null;
  setSel(env, -1);
}

function restoreSnapshot(
  env: PlanEnv,
  floor: number,
  snapshot: PlanElement[]
): void {
  // Mutate the LIVE per-floor array in place (single cached reference).
  const arr = env.els(floor);
  arr.length = 0;
  for (const el of deepCopyEls(snapshot)) arr.push(el);
}

export function undo(env: PlanEnv): void {
  const st = env.st;
  if (!st.undoStack.length) return;
  const entry = st.undoStack.pop();
  if (!entry) return;
  // Stash current state on the redo stack first.
  st.redoStack.push({
    gId: entry.gId,
    floor: entry.floor,
    snapshot: snapshotElements(env, entry.floor),
  });
  restoreSnapshot(env, entry.floor, entry.snapshot);
  // Cancel any in-progress drag so we don't write stale state on mouseup
  clearDragsAfterHistory(env);
  if (entry.floor !== env.selectedFloor()) env.setFloor(entry.floor);
  env.commit();
  env.repaint();
}

export function redo(env: PlanEnv): void {
  const st = env.st;
  if (!st.redoStack.length) return;
  const entry = st.redoStack.pop();
  if (!entry) return;
  st.undoStack.push({
    gId: entry.gId,
    floor: entry.floor,
    snapshot: snapshotElements(env, entry.floor),
  });
  restoreSnapshot(env, entry.floor, entry.snapshot);
  clearDragsAfterHistory(env);
  if (entry.floor !== env.selectedFloor()) env.setFloor(entry.floor);
  env.commit();
  env.repaint();
}

/* ── tool activation (legacy _activateTool, 7954–7978) ───────────────── */
export function activateTool(env: PlanEnv, name: string): void {
  const st = env.st;
  if (st.activeTool === name) return;
  st.activeTool = name;
  // Legacy toggled the .bld3d-tool button classes here — controller UI now.
  st.roomDraftPoints = [];
  st.hoveredCellRing = null; // v495
  st.measurePoints = []; // v495
  st.measureDone = false; // v495
  st.doorDraft = null; // v495
  st.wallPenLast = null;
  st.wallPenDrag = null;
  st.grabbedVertex = null;
  st.movingElement = null;
  scr(st).transform = null;
  setSel(env, -1);
  st.lastSelectedVertex = null; // v495
  st.mergeTarget = null; // v495
  st.penSnap = null; // v495
  st.cutHover = null; // v495
  updateCursor(env); // v495
  // Legacy: _wkLastSel = -2; _syncWallKindUI() (v505) — tool-options UI
  // refresh is the controller's job now (outside the canvas contract).
  env.repaint();
}

/* ── small geometry helpers (legacy locals) ──────────────────────────── */
function mirror(
  px: number,
  py: number,
  ox: number,
  oy: number
): { x: number; y: number } {
  return { x: 2 * ox - px, y: 2 * oy - py };
}

// v495: furniture footprint (metres) by sub-type — width × depth.
function furnDims(sub: string | undefined): { w: number; d: number } {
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

function pointToSeg(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1,
    dy = y2 - y1,
    L = dx * dx + dy * dy;
  if (!L) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / L));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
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

// True if an existing room already covers this cell (click is a no-op).
function cellOccupiedByRoom(env: PlanEnv, cell: number[][]): boolean {
  const els = ELS(env);
  const pt = interiorPoint(cell);
  for (const el of els) {
    if (el.type === 'room' && el.ring && pointInRing(pt[0], pt[1], el.ring))
      return true;
  }
  return false;
}

/* ── hit-tests (legacy 7005–7039, 7999–8036, 6041–6060) ──────────────── */
// Vertex hit-test in model space. Returns { elIdx, kind, vertIdx } or null.
function hitTestVertex(
  env: PlanEnv,
  mx: number,
  my: number,
  tol: number
): VertexRef | null {
  const tolSq = tol * tol;
  const els = ELS(env);
  // Walk in reverse so topmost (latest) wins, matching the draw order.
  for (let i = els.length - 1; i >= 0; i--) {
    const el = els[i];
    if (el.type === 'room' && el.ring) {
      for (let v = 0; v < el.ring.length; v++) {
        const dx = el.ring[v][0] - mx,
          dy = el.ring[v][1] - my;
        if (dx * dx + dy * dy < tolSq)
          return { elIdx: i, kind: 'room', vertIdx: v };
      }
    } else if (el.type === 'wall' || el.type === 'stairs') {
      // v495: control handles take priority (drawn on top).
      if (el.type === 'wall' && el.c1x != null) {
        const c1dx = el.c1x - mx,
          c1dy = (el.c1y as number) - my;
        if (c1dx * c1dx + c1dy * c1dy < tolSq)
          return { elIdx: i, kind: 'wall-c1', vertIdx: 0 };
      }
      if (el.type === 'wall' && el.c2x != null) {
        const c2dx = el.c2x - mx,
          c2dy = (el.c2y as number) - my;
        if (c2dx * c2dx + c2dy * c2dy < tolSq)
          return { elIdx: i, kind: 'wall-c2', vertIdx: 0 };
      }
      const adx = (el.x1 as number) - mx,
        ady = (el.y1 as number) - my;
      if (adx * adx + ady * ady < tolSq)
        return { elIdx: i, kind: el.type + '-a', vertIdx: 0 };
      const bdx = (el.x2 as number) - mx,
        bdy = (el.y2 as number) - my;
      if (bdx * bdx + bdy * bdy < tolSq)
        return { elIdx: i, kind: el.type + '-b', vertIdx: 0 };
    } else if (el.type === 'door' || el.type === 'camera') {
      const dx = (el.x as number) - mx,
        dy = (el.y as number) - my;
      if (dx * dx + dy * dy < tolSq)
        return { elIdx: i, kind: el.type, vertIdx: 0 };
    }
  }
  return null;
}

// Hit-test in model space → topmost element index, or -1.
function hitTestElement(env: PlanEnv, mx: number, my: number): number {
  const els = ELS(env);
  // TODO-3b2: legacy v590 camera-place mode (window._camPlaceMode) restricted
  // hits to cameras during the Add Camera wizard — wizard integration later.
  // v495: PASS 1 — precise elements (walls, doors, cameras, stairs) win over
  // rooms, so a wall sitting inside a room area is still selectable.
  for (let i = els.length - 1; i >= 0; i--) {
    const el = els[i];
    if (
      el.type === 'camera' &&
      Math.hypot((el.x as number) - mx, (el.y as number) - my) < 1.2
    )
      return i;
    if (el.type === 'furniture') {
      // v495: oriented bounding box
      const dm = furnDims(el.sub),
        r = (-(el.rot || 0) * Math.PI) / 180;
      const c = Math.cos(r),
        s = Math.sin(r),
        ddx = mx - (el.x as number),
        ddy = my - (el.y as number);
      const lx = ddx * c - ddy * s,
        ly = ddx * s + ddy * c;
      if (Math.abs(lx) <= dm.w / 2 + 0.15 && Math.abs(ly) <= dm.d / 2 + 0.15)
        return i;
    }
    if (
      el.type === 'door' &&
      el.x1 != null &&
      pointToSeg(
        mx,
        my,
        el.x1,
        el.y1 as number,
        el.x2 as number,
        el.y2 as number
      ) < 0.6
    )
      return i;
    if (
      el.type === 'door' &&
      el.x1 == null &&
      Math.hypot((el.x as number) - mx, (el.y as number) - my) < 1.0
    )
      return i;
    if (
      el.type === 'wall' &&
      pointToSeg(
        mx,
        my,
        el.x1 as number,
        el.y1 as number,
        el.x2 as number,
        el.y2 as number
      ) < 0.8
    )
      return i;
    if (el.type === 'stairs') {
      const xn = Math.min(el.x1 as number, el.x2 as number) - 0.5,
        xx = Math.max(el.x1 as number, el.x2 as number) + 0.5;
      const yn = Math.min(el.y1 as number, el.y2 as number) - 0.5,
        yx = Math.max(el.y1 as number, el.y2 as number) + 0.5;
      if (mx >= xn && mx <= xx && my >= yn && my <= yx) return i;
    }
  }
  // PASS 2 — rooms (area) as a fallback when no precise element was hit.
  for (let i = els.length - 1; i >= 0; i--) {
    const el = els[i];
    if (el.type === 'room' && el.ring && pointInRing(mx, my, el.ring)) return i;
  }
  return -1;
}

// Nearest straight wall to (mx,my); returns its frame + projected point.
interface DoorWallHit {
  wallIdx: number;
  ax: number;
  ay: number;
  ux: number;
  uy: number;
  L: number;
  t: number;
  px: number;
  py: number;
}
function doorWallHit(env: PlanEnv, mx: number, my: number): DoorWallHit | null {
  const els = ELS(env);
  let best: DoorWallHit | null = null,
    bd = 0.8;
  for (let i = 0; i < els.length; i++) {
    const e = els[i];
    if (e.type !== 'wall') continue;
    if (e.c1x != null || e.c2x != null) continue; // doors go on straight walls
    const c = closestOnSeg(
      mx,
      my,
      e.x1 as number,
      e.y1 as number,
      e.x2 as number,
      e.y2 as number
    );
    if (c[2] < bd) {
      const L = Math.hypot(
        (e.x2 as number) - (e.x1 as number),
        (e.y2 as number) - (e.y1 as number)
      );
      if (L < 0.2) continue;
      const ux = ((e.x2 as number) - (e.x1 as number)) / L,
        uy = ((e.y2 as number) - (e.y1 as number)) / L;
      const t = (c[0] - (e.x1 as number)) * ux + (c[1] - (e.y1 as number)) * uy;
      bd = c[2];
      best = {
        wallIdx: i,
        ax: e.x1 as number,
        ay: e.y1 as number,
        ux,
        uy,
        L,
        t,
        px: c[0],
        py: c[1],
      };
    }
  }
  return best;
}

// v495: Cut tool — nearest point on a straight wall under the cursor.
function cutHoverAt(
  env: PlanEnv,
  mx: number,
  my: number
): { elIdx: number; x: number; y: number } | null {
  const els = ELS(env);
  const tol = 14 / Math.max(env.st.planScale, 0.0001);
  let bestIdx = -1,
    bestD = tol,
    bestPt: [number, number] | null = null;
  for (let i = 0; i < els.length; i++) {
    const el = els[i];
    if (el.type !== 'wall' || el.c1x != null || el.c2x != null) continue; // straight only
    const q = closestOnSeg(
      mx,
      my,
      el.x1 as number,
      el.y1 as number,
      el.x2 as number,
      el.y2 as number
    );
    if (q[2] < bestD) {
      const dA = Math.hypot(q[0] - (el.x1 as number), q[1] - (el.y1 as number));
      const dB = Math.hypot(q[0] - (el.x2 as number), q[1] - (el.y2 as number));
      if (dA > 0.2 && dB > 0.2) {
        bestD = q[2];
        bestIdx = i;
        bestPt = [q[0], q[1]];
      }
    }
  }
  if (bestIdx >= 0 && bestPt)
    return { elIdx: bestIdx, x: bestPt[0], y: bestPt[1] };
  return null;
}

// v495: snapping for the WALL PEN — vertex first, then straight-wall edge
// (T-junction, `splitWall` on commit). Tolerance is screen-relative.
function penSnapPoint(
  env: PlanEnv,
  mx: number,
  my: number
): MergeTargetX | null {
  const st = env.st;
  const els = ELS(env);
  const tol = 14 / Math.max(st.planScale, 0.0001);
  // (1) snap to a vertex first
  let bestV: { x: number; y: number } | null = null,
    bestVD = tol;
  const penLast = st.wallPenLast as WallPenLastX | null;
  const skipX = penLast ? penLast.x : null;
  const skipY = penLast ? penLast.y : null;
  const considerV = (x: number, y: number) => {
    if (
      skipX !== null &&
      Math.abs(x - skipX) < 1e-6 &&
      Math.abs(y - (skipY as number)) < 1e-6
    )
      return;
    const d = Math.hypot(x - mx, y - my);
    if (d < bestVD) {
      bestVD = d;
      bestV = { x, y };
    }
  };
  for (const el of els) {
    if (el.type === 'wall' || el.type === 'stairs') {
      considerV(el.x1 as number, el.y1 as number);
      considerV(el.x2 as number, el.y2 as number);
    } else if (el.type === 'room' && el.ring) {
      for (const p of el.ring) considerV(p[0], p[1]);
    }
  }
  for (const poly of env.floorPolys()) {
    if (poly.ring) for (const p of poly.ring) considerV(p[0], p[1]);
  }
  if (bestV) {
    const v = bestV as { x: number; y: number };
    return { x: v.x, y: v.y, splitWall: null };
  }
  // (2) snap onto a straight wall's edge → T-junction (split on commit)
  let bestIdx = -1,
    bestED = tol,
    bestPt: [number, number] | null = null;
  for (let i = 0; i < els.length; i++) {
    const el = els[i];
    if (el.type !== 'wall') continue;
    if (el.c1x != null || el.c2x != null) continue; // straight walls only
    const q = closestOnSeg(
      mx,
      my,
      el.x1 as number,
      el.y1 as number,
      el.x2 as number,
      el.y2 as number
    );
    if (q[2] < bestED) {
      const dA = Math.hypot(q[0] - (el.x1 as number), q[1] - (el.y1 as number));
      const dB = Math.hypot(q[0] - (el.x2 as number), q[1] - (el.y2 as number));
      if (dA > 0.25 && dB > 0.25) {
        bestED = q[2];
        bestIdx = i;
        bestPt = [q[0], q[1]];
      }
    }
  }
  if (bestIdx >= 0 && bestPt)
    return { x: bestPt[0], y: bestPt[1], splitWall: { elIdx: bestIdx } };
  return null;
}

// v495: while an anchor is dragged (Direct Select), nearest OTHER vertex in
// snap range (weld position), then straight-wall edge (T-junction on release),
// then building-perimeter edge. Tolerance ~16 px screen-relative.
function findMergeTarget(
  env: PlanEnv,
  mx: number,
  my: number
): MergeTargetX | null {
  const st = env.st;
  if (!st.grabbedVertex) return null;
  const els = ELS(env);
  const g = st.grabbedVertex;
  const tol = 16 / Math.max(st.planScale, 0.0001);
  // (1) snap to a VERTEX first
  let bestV: { x: number; y: number } | null = null,
    bestVD = tol;
  const considerV = (x: number, y: number, isSelf: boolean) => {
    if (isSelf) return;
    const d = Math.hypot(x - mx, y - my);
    if (d < bestVD) {
      bestVD = d;
      bestV = { x, y };
    }
  };
  for (let i = 0; i < els.length; i++) {
    const el = els[i];
    if (el.type === 'wall' || el.type === 'stairs') {
      considerV(el.x1 as number, el.y1 as number, g.elIdx === i);
      considerV(el.x2 as number, el.y2 as number, g.elIdx === i);
    } else if (el.type === 'room' && el.ring) {
      for (let v = 0; v < el.ring.length; v++)
        considerV(
          el.ring[v][0],
          el.ring[v][1],
          g.elIdx === i && g.kind === 'room' && g.vertIdx === v
        );
    }
  }
  for (const poly of env.floorPolys()) {
    if (poly.ring) for (const pt of poly.ring) considerV(pt[0], pt[1], false);
  }
  if (bestV) {
    const v = bestV as { x: number; y: number };
    return { x: v.x, y: v.y, splitWall: null };
  }
  // (2) stick onto a straight wall's EDGE — a T-junction (split on release).
  let bestIdx = -1,
    bestED = tol,
    bestPt: [number, number] | null = null;
  for (let i = 0; i < els.length; i++) {
    const el = els[i];
    if (el.type !== 'wall' || i === g.elIdx) continue;
    if (el.c1x != null || el.c2x != null) continue; // straight walls only
    const q = closestOnSeg(
      mx,
      my,
      el.x1 as number,
      el.y1 as number,
      el.x2 as number,
      el.y2 as number
    );
    if (q[2] < bestED) {
      const dA = Math.hypot(q[0] - (el.x1 as number), q[1] - (el.y1 as number));
      const dB = Math.hypot(q[0] - (el.x2 as number), q[1] - (el.y2 as number));
      if (dA > 0.2 && dB > 0.2) {
        bestED = q[2];
        bestIdx = i;
        bestPt = [q[0], q[1]];
      }
    }
  }
  if (bestIdx >= 0 && bestPt)
    return { x: bestPt[0], y: bestPt[1], splitWall: { elIdx: bestIdx } };
  // (3) stick onto the building PERIMETER edge (synthetic walls → no split).
  let bestPD = tol,
    bestPpt: [number, number] | null = null;
  for (const w of buildPerimeterWallsFor(
    env.floorPolys()
  ) as unknown as ElX[]) {
    const q = closestOnSeg(
      mx,
      my,
      w.x1 as number,
      w.y1 as number,
      w.x2 as number,
      w.y2 as number
    );
    if (q[2] < bestPD) {
      bestPD = q[2];
      bestPpt = [q[0], q[1]];
    }
  }
  if (bestPpt) return { x: bestPpt[0], y: bestPpt[1], splitWall: null };
  return null;
}

// v495: split a straight wall at (px,py) into two walls sharing that point.
function splitWallAt(
  env: PlanEnv,
  elIdx: number,
  px: number,
  py: number
): void {
  const els = ELS(env);
  const w = els[elIdx];
  if (!w || w.type !== 'wall' || w.c1x != null || w.c2x != null) return;
  const dA = Math.hypot(px - (w.x1 as number), py - (w.y1 as number)),
    dB = Math.hypot(px - (w.x2 as number), py - (w.y2 as number));
  if (dA < 0.2 || dB < 0.2) return; // too close to an end
  const w2: ElX = { type: 'wall', x1: px, y1: py, x2: w.x2, y2: w.y2 };
  w.x2 = px;
  w.y2 = py;
  els.splice(elIdx + 1, 0, w2);
  env.commit();
}

// Find every wall/stair endpoint at (oldX, oldY) other than skipIdx and
// translate it to (newX, newY) — keeps connected polylines joined (v495).
function moveSharedEndpoints(
  els: ElX[],
  skipIdx: number,
  oldX: number,
  oldY: number,
  newX: number,
  newY: number
): void {
  const TOL = 0.02; // metres — exact-shared point match
  const dx = newX - oldX,
    dy = newY - oldY;
  for (let i = 0; i < els.length; i++) {
    if (i === skipIdx) continue;
    const other = els[i];
    if (other.type !== 'wall' && other.type !== 'stairs') continue;
    if (
      Math.abs((other.x1 as number) - oldX) < TOL &&
      Math.abs((other.y1 as number) - oldY) < TOL
    ) {
      if (other.type === 'wall' && other.c1x != null) {
        other.c1x += dx;
        (other.c1y as number) += dy;
      }
      other.x1 = newX;
      other.y1 = newY;
    }
    if (
      Math.abs((other.x2 as number) - oldX) < TOL &&
      Math.abs((other.y2 as number) - oldY) < TOL
    ) {
      if (other.type === 'wall' && other.c2x != null) {
        other.c2x += dx;
        (other.c2y as number) += dy;
      }
      other.x2 = newX;
      other.y2 = newY;
    }
  }
}

function moveGrabbedVertex(env: PlanEnv, mx: number, my: number): void {
  const st = env.st;
  if (!st.grabbedVertex) return;
  const els = ELS(env);
  const el = els[st.grabbedVertex.elIdx];
  if (!el) return;

  // v495: capture the OLD position BEFORE the move so other endpoints at
  // that exact spot move together (connected polylines stay joined).
  let oldX: number | null = null,
    oldY: number | null = null;
  switch (st.grabbedVertex.kind) {
    case 'wall-a':
    case 'stairs-a':
      oldX = el.x1 as number;
      oldY = el.y1 as number;
      break;
    case 'wall-b':
    case 'stairs-b':
      oldX = el.x2 as number;
      oldY = el.y2 as number;
      break;
  }

  switch (st.grabbedVertex.kind) {
    case 'room':
      if (el.ring) {
        el.ring[st.grabbedVertex.vertIdx][0] = mx;
        el.ring[st.grabbedVertex.vertIdx][1] = my;
      }
      break;
    case 'wall-a': {
      if (el.c1x != null) {
        el.c1x += mx - (el.x1 as number);
        (el.c1y as number) += my - (el.y1 as number);
      }
      el.x1 = mx;
      el.y1 = my;
      break;
    }
    case 'wall-b': {
      if (el.c2x != null) {
        el.c2x += mx - (el.x2 as number);
        (el.c2y as number) += my - (el.y2 as number);
      }
      el.x2 = mx;
      el.y2 = my;
      break;
    }
    case 'wall-c1':
      el.c1x = mx;
      el.c1y = my;
      break;
    case 'wall-c2':
      el.c2x = mx;
      el.c2y = my;
      break;
    case 'stairs-a':
      el.x1 = mx;
      el.y1 = my;
      break;
    case 'stairs-b':
      el.x2 = mx;
      el.y2 = my;
      break;
    case 'door':
    case 'camera':
      el.x = mx;
      el.y = my;
      break;
  }

  // v495: cascade to any OTHER wall/stair endpoint at the same old position.
  if (oldX !== null) {
    moveSharedEndpoints(
      els,
      st.grabbedVertex.elIdx,
      oldX,
      oldY as number,
      mx,
      my
    );
  }
}

/* ── translate / bbox / scale / rotate (legacy 7247–7363) ────────────── */
function translateElement(el: ElX, dx: number, dy: number): void {
  if (el.type === 'wall') {
    (el.x1 as number) += dx;
    (el.y1 as number) += dy;
    (el.x2 as number) += dx;
    (el.y2 as number) += dy;
    if (el.c1x != null) {
      el.c1x += dx;
      (el.c1y as number) += dy;
    }
    if (el.c2x != null) {
      el.c2x += dx;
      (el.c2y as number) += dy;
    }
  } else if (el.type === 'stairs') {
    (el.x1 as number) += dx;
    (el.y1 as number) += dy;
    (el.x2 as number) += dx;
    (el.y2 as number) += dy;
  } else if (el.type === 'door') {
    if (el.x1 != null) {
      el.x1 += dx;
      (el.y1 as number) += dy;
      (el.x2 as number) += dx;
      (el.y2 as number) += dy;
    } else {
      (el.x as number) += dx;
      (el.y as number) += dy;
    }
  } else if (el.type === 'camera') {
    (el.x as number) += dx;
    (el.y as number) += dy;
  } else if (el.type === 'furniture') {
    (el.x as number) += dx;
    (el.y as number) += dy;
  } else if (el.type === 'room' && el.ring) {
    for (const p of el.ring) {
      p[0] += dx;
      p[1] += dy;
    }
  }
}

interface BBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}
// v495: bounding box in MODEL space for any element type.
function bboxOfElement(el: ElX): BBox | null {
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
    // v495: bbox = ±radius around the hinge (min-px pad happens later).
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

// Apply uniform/non-uniform scale relative to a pivot (ox, oy), model space.
function scaleElement(
  el: ElX,
  sx: number,
  sy: number,
  ox: number,
  oy: number
): void {
  const apply = (p: number[]) => {
    p[0] = ox + (p[0] - ox) * sx;
    p[1] = oy + (p[1] - oy) * sy;
  };
  if (el.type === 'room' && el.ring) {
    for (const p of el.ring) apply(p);
  } else if (el.type === 'wall' || el.type === 'stairs') {
    const a = [el.x1 as number, el.y1 as number];
    apply(a);
    el.x1 = a[0];
    el.y1 = a[1];
    const b = [el.x2 as number, el.y2 as number];
    apply(b);
    el.x2 = b[0];
    el.y2 = b[1];
    if (el.c1x != null) {
      const c = [el.c1x, el.c1y as number];
      apply(c);
      el.c1x = c[0];
      el.c1y = c[1];
    }
    if (el.c2x != null) {
      const c = [el.c2x, el.c2y as number];
      apply(c);
      el.c2x = c[0];
      el.c2y = c[1];
    }
  } else if (el.type === 'camera') {
    const p = [el.x as number, el.y as number];
    apply(p);
    el.x = p[0];
    el.y = p[1];
  } else if (el.type === 'door') {
    // v495: hinge follows the scale; radius scales by avg(sx, sy).
    const p = [el.x as number, el.y as number];
    apply(p);
    el.x = p[0];
    el.y = p[1];
    const k = (sx + sy) / 2;
    const next = (el.radius != null ? el.radius : 0.85) * k;
    el.radius = Math.max(0.25, Math.min(4, next));
  }
}

// Rotate by theta radians around (ox, oy), model space. v495: stairs + doors
// track rotation fields; v495 rooms only spin hatch/label (el.rot degrees);
// v511 stairs rotate their endpoints (turns the run direction).
function rotateElement(el: ElX, theta: number, ox: number, oy: number): void {
  const ct = Math.cos(theta),
    st = Math.sin(theta);
  const apply = (p: number[]) => {
    const dx = p[0] - ox,
      dy = p[1] - oy;
    p[0] = ox + dx * ct - dy * st;
    p[1] = oy + dx * st + dy * ct;
  };
  if (el.type === 'room' && el.ring) {
    el.rot = (el.rot || 0) + (theta * 180) / Math.PI;
  } else if (el.type === 'wall') {
    const a = [el.x1 as number, el.y1 as number];
    apply(a);
    el.x1 = a[0];
    el.y1 = a[1];
    const b = [el.x2 as number, el.y2 as number];
    apply(b);
    el.x2 = b[0];
    el.y2 = b[1];
    if (el.c1x != null) {
      const c = [el.c1x, el.c1y as number];
      apply(c);
      el.c1x = c[0];
      el.c1y = c[1];
    }
    if (el.c2x != null) {
      const c = [el.c2x, el.c2y as number];
      apply(c);
      el.c2x = c[0];
      el.c2y = c[1];
    }
  } else if (el.type === 'stairs') {
    const a = [el.x1 as number, el.y1 as number];
    apply(a);
    el.x1 = a[0];
    el.y1 = a[1];
    const b = [el.x2 as number, el.y2 as number];
    apply(b);
    el.x2 = b[0];
    el.y2 = b[1];
  } else if (el.type === 'door') {
    el.rotation = (el.rotation || 0) + theta;
  } else if (el.type === 'camera') {
    // Cameras carry rotation in DEGREES for the FOV direction.
    el.rotation = ((el.rotation || 0) + (theta * 180) / Math.PI + 360) % 360;
  }
}

/* ── transform handles (legacy 7370–7571) ────────────────────────────── */
interface HandlePt {
  key: string;
  cx: number;
  cy: number;
}
function transformHandlesFor(env: PlanEnv, el: ElX): HandlePt[] {
  const bb = bboxOfElement(el);
  if (!bb) return [];
  let nwC: { x: number; y: number },
    neC: { x: number; y: number },
    seC: { x: number; y: number },
    swC: { x: number; y: number },
    nC: { x: number; y: number },
    sC: { x: number; y: number },
    eC: { x: number; y: number },
    wC: { x: number; y: number };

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
    // v495: model-space bbox so resize handles mean "scale by this factor".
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
    // v495: pad out to a minimum in canvas pixels so tiny elements still
    // expose every handle.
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
  let rotC = { x: nC.x, y: nC.y - 28 };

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
    const rotateAround = (p: { x: number; y: number }) => {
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

// Hit-test the 9 transform handles → handle key or null. v691: cameras get
// NO handles at all (a click on a selected camera always drags it).
function handleHitTest(
  env: PlanEnv,
  canvasX: number,
  canvasY: number
): string | null {
  const st = env.st;
  if (st.selectedElIdx < 0 || st.activeTool !== 'select') return null;
  const els = ELS(env);
  const el = els[st.selectedElIdx];
  if (!el) return null;
  if (el.type === 'camera') return null;
  const handles = transformHandlesFor(env, el);
  const R = 9; // scale-handle radius
  const R_ROT = 14; // rotate-handle radius (bigger)
  const allowRot = el.type !== 'camera'; // v603
  for (const h of handles) {
    if (h.key === 'rot' && !allowRot) continue;
    const r = h.key === 'rot' ? R_ROT : R;
    if (Math.abs(canvasX - h.cx) < r && Math.abs(canvasY - h.cy) < r)
      return h.key;
  }
  if (!allowRot) return null;
  // Corner rotation zones (8–36 px from corner, outward side only)
  const ROT_INNER = 8,
    ROT_OUTER = 36;
  const nwH = handles.find((h) => h.key === 'nw');
  const seH = handles.find((h) => h.key === 'se');
  if (!nwH || !seH) return null;
  const bbCx = (nwH.cx + seH.cx) / 2,
    bbCy = (nwH.cy + seH.cy) / 2;
  for (const k of ['nw', 'ne', 'se', 'sw']) {
    const c = handles.find((h) => h.key === k);
    if (!c) continue;
    const dist = Math.hypot(canvasX - c.cx, canvasY - c.cy);
    if (dist > ROT_INNER && dist <= ROT_OUTER) {
      const dx = canvasX - c.cx,
        dy = canvasY - c.cy;
      const cdx = c.cx - bbCx,
        cdy = c.cy - bbCy;
      if (dx * cdx + dy * cdy > 0) return 'rot';
    }
  }
  return null;
}

// v495 — same as above for cursor feedback (uses effectiveTool).
function cursorForCanvasPoint(
  env: PlanEnv,
  canvasX: number,
  canvasY: number
): string | null {
  const st = env.st;
  if (st.selectedElIdx < 0 || effectiveTool(env) !== 'select') return null;
  const els = ELS(env);
  const el = els[st.selectedElIdx];
  if (!el) return null;
  if (el.type === 'camera') return null; // v691: cameras only move
  const handles = transformHandlesFor(env, el);
  const R = 9,
    R_ROT = 14;
  const allowRot = el.type !== 'camera'; // v603
  for (const h of handles) {
    if (h.key === 'rot' && !allowRot) continue;
    const r = h.key === 'rot' ? R_ROT : R;
    if (Math.abs(canvasX - h.cx) < r && Math.abs(canvasY - h.cy) < r) {
      switch (h.key) {
        case 'nw':
        case 'se':
          return 'nwse-resize';
        case 'ne':
        case 'sw':
          return 'nesw-resize';
        case 'n':
        case 's':
          return 'ns-resize';
        case 'e':
        case 'w':
          return 'ew-resize';
        case 'rot':
          return _CURSOR_ROTATE;
      }
    }
  }
  if (!allowRot) return null;
  const ROT_INNER = 8,
    ROT_OUTER = 36;
  const nwH = handles.find((h) => h.key === 'nw');
  const seH = handles.find((h) => h.key === 'se');
  if (nwH && seH) {
    const bbCx = (nwH.cx + seH.cx) / 2,
      bbCy = (nwH.cy + seH.cy) / 2;
    for (const k of ['nw', 'ne', 'se', 'sw']) {
      const c = handles.find((h) => h.key === k);
      if (!c) continue;
      const dist = Math.hypot(canvasX - c.cx, canvasY - c.cy);
      if (dist > ROT_INNER && dist <= ROT_OUTER) {
        const dx = canvasX - c.cx,
          dy = canvasY - c.cy;
        const cdx = c.cx - bbCx,
          cdy = c.cy - bbCy;
        if (dx * cdx + dy * cdy > 0) return _CURSOR_ROTATE;
      }
    }
  }
  return null;
}

// Handle key → its model-space PIVOT (the fixed opposite corner/edge mid).
function pivotForHandle(el: ElX, key: string): { x: number; y: number } {
  const bb = bboxOfElement(el);
  if (!bb) return { x: 0, y: 0 };
  const cx = (bb.minX + bb.maxX) / 2;
  const cy = (bb.minY + bb.maxY) / 2;
  switch (key) {
    case 'nw':
      return { x: bb.maxX, y: bb.minY };
    case 'n':
      return { x: cx, y: bb.minY };
    case 'ne':
      return { x: bb.minX, y: bb.minY };
    case 'e':
      return { x: bb.minX, y: cy };
    case 'se':
      return { x: bb.minX, y: bb.maxY };
    case 's':
      return { x: cx, y: bb.maxY };
    case 'sw':
      return { x: bb.maxX, y: bb.maxY };
    case 'w':
      return { x: bb.maxX, y: cy };
    case 'rot':
      return { x: cx, y: cy };
  }
  return { x: cx, y: cy };
}

function deepCopyElement(el: ElX): ElX {
  // JSON works because all our element types are plain data.
  return JSON.parse(JSON.stringify(el)) as ElX;
}

/* ── v495: nudge the persistently-selected vertex by (dx, dy) metres ──── */
function nudgeLastSelectedVertex(env: PlanEnv, dx: number, dy: number): void {
  const st = env.st;
  if (!st.lastSelectedVertex) return;
  pushUndo(env); // v495: undo support
  const els = ELS(env);
  const el = els[st.lastSelectedVertex.elIdx];
  if (!el) return;
  // v495: capture OLD position so we can cascade to shared endpoints.
  let oldX: number | null = null,
    oldY: number | null = null;
  switch (st.lastSelectedVertex.kind) {
    case 'wall-a':
    case 'stairs-a':
      oldX = el.x1 as number;
      oldY = el.y1 as number;
      break;
    case 'wall-b':
    case 'stairs-b':
      oldX = el.x2 as number;
      oldY = el.y2 as number;
      break;
  }
  switch (st.lastSelectedVertex.kind) {
    case 'room':
      if (el.ring) {
        el.ring[st.lastSelectedVertex.vertIdx][0] += dx;
        el.ring[st.lastSelectedVertex.vertIdx][1] += dy;
      }
      break;
    case 'wall-a':
      (el.x1 as number) += dx;
      (el.y1 as number) += dy;
      if (el.c1x != null) {
        el.c1x += dx;
        (el.c1y as number) += dy;
      }
      break;
    case 'wall-b':
      (el.x2 as number) += dx;
      (el.y2 as number) += dy;
      if (el.c2x != null) {
        el.c2x += dx;
        (el.c2y as number) += dy;
      }
      break;
    case 'wall-c1':
      (el.c1x as number) += dx;
      (el.c1y as number) += dy;
      break;
    case 'wall-c2':
      (el.c2x as number) += dx;
      (el.c2y as number) += dy;
      break;
    case 'stairs-a':
      (el.x1 as number) += dx;
      (el.y1 as number) += dy;
      break;
    case 'stairs-b':
      (el.x2 as number) += dx;
      (el.y2 as number) += dy;
      break;
    case 'door':
    case 'camera':
      (el.x as number) += dx;
      (el.y as number) += dy;
      break;
  }
  // v495: cascade to shared endpoints (keep connected polyline joined)
  if (oldX !== null) {
    moveSharedEndpoints(
      els,
      st.lastSelectedVertex.elIdx,
      oldX,
      oldY as number,
      oldX + dx,
      (oldY as number) + dy
    );
  }
  env.commit();
  env.repaint();
}

/* ── attachPlanHandlers (legacy 6378–7003 + keyboard 7705–7889) ──────── */
export function attachPlanHandlers(env: PlanEnv): () => void {
  const st = env.st;
  const canvas = env.canvas;
  // Legacy v1063 also wired the #bld3d-plan-floor-slider here — controller
  // now routes floor switching through env.setFloor.

  const getModel = (e: MouseEvent) => {
    const r = canvas.getBoundingClientRect();
    return canvasToModel(env, e.clientX - r.left, e.clientY - r.top);
  };

  // ── Click / mousedown ──────────────────────────────────────────────
  const onMouseDown = (e: MouseEvent) => {
    // v598 _navOnly guard: while a prompt/drawer is open the canvas must
    // not edit — a Delete/reselect would shift the drawer's editIdx target
    // (the prompts carry their own close/cancel affordances here).
    if (env.promptOpen?.()) return;

    // v495: Option (Alt) + drag → orbit. The pivot is the MODEL point at
    // the canvas centre — captured here at drag start; mousemove re-anchors
    // it each frame so the scene rotates around what you're looking at.
    if (e.altKey) {
      const cx0 = canvas.clientWidth / 2;
      const cy0 = canvas.clientHeight / 2;
      const pivot = canvasToModel(env, cx0, cy0);
      st.viewRotDrag = {
        sx: e.clientX,
        sy: e.clientY,
        startYaw: st.viewRotation,
        startTilt: st.viewTilt,
        pivotMx: pivot.x,
        pivotMy: pivot.y,
        pivotCanvasX: cx0,
        pivotCanvasY: cy0,
      } as unknown as PlanCanvasState['viewRotDrag'];
      canvas.style.cursor = _CURSOR_ROTATE;
      e.preventDefault();
      return;
    }

    // v495: hand tool (Space held) — start panning.
    if (st.planHandMode) {
      const r = canvas.getBoundingClientRect();
      st.planPanLastCx = e.clientX - r.left;
      st.planPanLastCy = e.clientY - r.top;
      canvas.style.cursor = 'grabbing';
      return;
    }

    const m = getModel(e);
    const T = effectiveTool(env); // v495: Cmd held → 'direct'

    if (T === 'select') {
      // V: handle hit-test → element hit-test → empty. v495: the 8 bbox
      // handles + the rotate handle take precedence (Illustrator-style).
      const r = canvas.getBoundingClientRect();
      const cx = e.clientX - r.left,
        cy = e.clientY - r.top;
      const handle = handleHitTest(env, cx, cy);
      if (handle) {
        const els = ELS(env);
        const el = els[st.selectedElIdx];
        const piv = pivotForHandle(el, handle);
        const startAngle =
          handle === 'rot' ? Math.atan2(m.y - piv.y, m.x - piv.x) : 0;
        const startVec =
          handle === 'rot' ? null : { x: m.x - piv.x, y: m.y - piv.y };
        pushUndo(env); // v495: undo support
        scr(st).transform = {
          mode: handle === 'rot' ? 'rotate' : 'scale',
          handle,
          pivot: piv,
          snapshot: deepCopyElement(el),
          startAngle,
          startVec,
        };
        // v495: lock the cursor to the operation for the drag duration.
        switch (handle) {
          case 'nw':
          case 'se':
            canvas.style.cursor = 'nwse-resize';
            break;
          case 'ne':
          case 'sw':
            canvas.style.cursor = 'nesw-resize';
            break;
          case 'n':
          case 's':
            canvas.style.cursor = 'ns-resize';
            break;
          case 'e':
          case 'w':
            canvas.style.cursor = 'ew-resize';
            break;
          case 'rot':
            canvas.style.cursor = _CURSOR_ROTATE;
            break;
        }
        return;
      }
      const idx = hitTestElement(env, m.x, m.y);
      if (idx >= 0) {
        pushUndo(env); // v495: undo for whole-element move
        setSel(env, idx);
        st.movingElement = { elIdx: idx, lastMx: m.x, lastMy: m.y };
        // TODO-3b2: legacy v691/v693 re-pointed an already-open camera
        // settings panel at the just-clicked camera — prompt panel lands
        // in 3b2 (env.openPrompt).
      } else {
        setSel(env, -1);
        // TODO-3b2: legacy v693 also dismissed the open camera settings
        // panel on empty-space click (_closePrompt).
      }
      env.repaint();
    } else if (T === 'direct') {
      // A: pick a single anchor point + persist it as the selection so
      // arrow keys can nudge it.
      const hit = hitTestVertex(env, m.x, m.y, 0.9);
      if (hit) {
        pushUndo(env); // v495: undo for vertex drag
        st.grabbedVertex = hit;
        st.lastSelectedVertex = hit; // v495: persistent
        setSel(env, hit.elIdx);
        env.repaint();
      } else {
        // Click in empty space → clear the persistent selection.
        st.lastSelectedVertex = null;
        env.repaint();
      }
    } else if (T === 'wall') {
      // v495: clicking very close to the last anchor ends the chain.
      const penLast = st.wallPenLast as WallPenLastX | null;
      if (penLast && Math.hypot(m.x - penLast.x, m.y - penLast.y) < 0.6) {
        st.wallPenLast = null;
        st.wallPenDrag = null;
        env.repaint();
        return;
      }
      // Start placing a new anchor; mouseup commits. A drag during the
      // click becomes the OUT handle (control arm) of the anchor.
      // v495: snap to a vertex, or onto a wall edge — edge case splits
      // that wall so the anchor becomes a shared point (T-junction).
      let ax = m.x,
        ay = m.y;
      const ps = penSnapPoint(env, m.x, m.y);
      if (ps) {
        ax = ps.x;
        ay = ps.y;
        if (ps.splitWall) {
          pushUndo(env);
          splitWallAt(env, ps.splitWall.elIdx, ax, ay);
        }
      }
      st.wallPenDrag = {
        mx: ax,
        my: ay,
        handleMx: ax,
        handleMy: ay,
        dragged: false,
      } as unknown as PlanCanvasState['wallPenDrag'];
      env.repaint();
    } else if (T === 'room') {
      // v495: name the room AT creation — open the prompt with the picked
      // cell. TODO-3b2: cellAtPoint + openPrompt are 3b2 hooks; no-op when
      // absent.
      const cell = env.cellAtPoint ? env.cellAtPoint(m.x, m.y) : null;
      if (cell && !cellOccupiedByRoom(env, cell)) {
        st.hoveredCellRing = null;
        env.openPrompt?.({ kind: 'room', ring: cell });
      }
    } else if (T === 'camera') {
      // TODO-3b2: camera placement flows through the prompt panel hook.
      env.openPrompt?.({ kind: 'camera', x: m.x, y: m.y });
    } else if (T === 'furniture') {
      // v495: place a 2D furniture symbol at the click point (rot 0; R rotates).
      pushUndo(env);
      const els = ELS(env);
      els.push({ type: 'furniture', sub: st.furnKind, x: m.x, y: m.y, rot: 0 });
      env.commit();
      setSel(env, els.length - 1); // v495: select it (R rotates; stay in Furniture tool)
      env.repaint();
    } else if (T === 'cut') {
      // v495: scissors — split the wall under the cursor at the cut point.
      const hit = st.cutHover || cutHoverAt(env, m.x, m.y);
      if (hit) {
        pushUndo(env);
        splitWallAt(env, hit.elIdx, hit.x, hit.y);
        st.cutHover = null;
        env.repaint();
      }
    } else if (T === 'erase') {
      const els = ELS(env);
      const idx = hitTestElement(env, m.x, m.y);
      if (idx >= 0) {
        pushUndo(env); // v495
        els.splice(idx, 1);
        env.commit();
        setSel(env, -1);
        st.lastSelectedVertex = null;
        env.repaint();
      }
    } else if (T === 'door') {
      // v495: click a point ON a wall, move to snap the length (1/1.5/2/2.5 m),
      // click again to place. The opening is cut out of the wall on render.
      if (!st.doorDraft) {
        const hit = doorWallHit(env, m.x, m.y);
        if (hit) {
          st.doorDraft = {
            ax: hit.ax,
            ay: hit.ay,
            ux: hit.ux,
            uy: hit.uy,
            L: hit.L,
            startT: hit.t,
            endT: hit.t,
            len: 0,
          };
          env.repaint();
        }
      } else {
        const d = st.doorDraft;
        if (d.len >= 0.5) {
          pushUndo(env);
          const els = ELS(env);
          els.push({
            type: 'door',
            height: 2,
            sw: st.doorSwing,
            ang: st.doorAngle,
            x1: d.ax + d.ux * d.startT,
            y1: d.ay + d.uy * d.startT,
            x2: d.ax + d.ux * d.endT,
            y2: d.ay + d.uy * d.endT,
          });
          env.commit();
        }
        st.doorDraft = null;
        env.repaint();
      }
    } else if (T === 'stairs') {
      st.planDragStart = {
        cx: m.x,
        cy: m.y,
        curMx: m.x,
        curMy: m.y,
        kind: 'stairs',
      } as unknown as PlanCanvasState['planDragStart'];
    } else if (T === 'measure') {
      // v495: area-measure — click to drop points. A click after the
      // previous measurement was closed starts a fresh one.
      if (st.measureDone) {
        st.measurePoints = [];
        st.measureDone = false;
      }
      st.measurePoints.push([m.x, m.y]);
      env.repaint();
    }
  };

  // ── Move (preview + hover for pen + vertex / element drag) ─────────
  const onMouseMove = (e: MouseEvent) => {
    const m = getModel(e);
    st.planHoverModel = { x: m.x, y: m.y };
    const r = canvas.getBoundingClientRect();
    const cx = e.clientX - r.left,
      cy = e.clientY - r.top;

    // v495: Alt+drag orbit — after updating yaw/tilt, re-project the
    // captured pivot and shift the origin so its model point stays pinned
    // to the canvas pixel it started under (3D-viewer tumble feel).
    const vrd = st.viewRotDrag as unknown as ViewRotDragX | null;
    if (vrd) {
      const dx = e.clientX - vrd.sx;
      const dy = e.clientY - vrd.sy;
      st.viewRotation = vrd.startYaw + dx / 200;
      let nextTilt = vrd.startTilt - dy / 250;
      if (nextTilt < 0) nextTilt = 0;
      if (nextTilt > TILT_MAX) nextTilt = TILT_MAX;
      st.viewTilt = nextTilt;
      // Re-anchor: project the pivot under the new angles, then offset
      // the canvas origin by the delta to its target pixel.
      const p = project(env, vrd.pivotMx, vrd.pivotMy, 0);
      st.planOriginX += vrd.pivotCanvasX - p.x;
      st.planOriginY += vrd.pivotCanvasY - p.y;
      // Legacy _updateViewRotReadout() (rotation° readout) — controller UI.
      env.repaint();
      return;
    }

    // v495: hand-tool pan (Space held). Update origin and re-render.
    if (st.planPanLastCx !== null) {
      st.planOriginX += cx - st.planPanLastCx;
      st.planOriginY += cy - (st.planPanLastCy as number);
      st.planPanLastCx = cx;
      st.planPanLastCy = cy;
      env.repaint();
      return;
    }

    // v495: pen drag — update the out-handle position as user drags.
    const penDrag = st.wallPenDrag as unknown as WallPenDragX | null;
    if (penDrag) {
      penDrag.handleMx = m.x;
      penDrag.handleMy = m.y;
      const dx = m.x - penDrag.mx;
      const dy = m.y - penDrag.my;
      if (Math.hypot(dx, dy) > 0.4) penDrag.dragged = true;
      env.repaint();
      return;
    }

    // v495: wall-pen hover snapping (drives rubber-band preview + merge
    // ring; the actual weld/split happens on mousedown).
    if (effectiveTool(env) === 'wall') {
      st.penSnap = penSnapPoint(env, m.x, m.y) as PlanCanvasState['penSnap'];
      if (st.penSnap) st.planHoverModel = { x: st.penSnap.x, y: st.penSnap.y };
    } else {
      st.penSnap = null;
    }

    // v495: Cut tool — track the wall + point the scissors will cut at.
    if (effectiveTool(env) === 'cut') {
      st.cutHover = cutHoverAt(env, m.x, m.y);
      env.repaint();
      return;
    }

    // v495: live transform (scale or rotate) for the selected element.
    const tr = scr(st).transform;
    if (tr) {
      const els = ELS(env);
      const el = els[st.selectedElIdx];
      if (!el) {
        scr(st).transform = null;
        return;
      }
      // Reset element to its snapshot, then apply the current transform.
      Object.assign(el, deepCopyElement(tr.snapshot));
      if (tr.mode === 'scale') {
        const v = tr.startVec as { x: number; y: number };
        const newVx = m.x - tr.pivot.x;
        const newVy = m.y - tr.pivot.y;
        let sx = 1,
          sy = 1;
        const onX = tr.handle.includes('e') || tr.handle.includes('w');
        const onY = tr.handle.includes('n') || tr.handle.includes('s');
        if (onX && Math.abs(v.x) > 0.01) sx = newVx / v.x;
        if (onY && Math.abs(v.y) > 0.01) sy = newVy / v.y;
        // Shift = uniform scale on corner handles
        if (e.shiftKey && onX && onY) {
          const s = Math.max(Math.abs(sx), Math.abs(sy)) * Math.sign(sx || 1);
          sx = s;
          sy = s * Math.sign(sy || 1);
        }
        if (!onX) sx = 1;
        if (!onY) sy = 1;
        scaleElement(el, sx, sy, tr.pivot.x, tr.pivot.y);
      } else if (tr.mode === 'rotate') {
        const ang = Math.atan2(m.y - tr.pivot.y, m.x - tr.pivot.x);
        let delta = ang - tr.startAngle;
        // Shift = snap to 15°
        if (e.shiftKey) {
          const step = Math.PI / 12;
          delta = Math.round(delta / step) * step;
        }
        rotateElement(el, delta, tr.pivot.x, tr.pivot.y);
      }
      env.repaint();
      return;
    }

    if (st.grabbedVertex) {
      // v495: if a nearby vertex is in range, snap the anchor onto it
      // exactly (weld) and flag it so the merge ring shows.
      const snap = findMergeTarget(env, m.x, m.y);
      st.mergeTarget = snap as PlanCanvasState['mergeTarget'];
      moveGrabbedVertex(env, snap ? snap.x : m.x, snap ? snap.y : m.y);
      env.repaint();
      return;
    }
    if (st.movingElement) {
      const els = ELS(env);
      const el = els[st.movingElement.elIdx];
      if (el) {
        const dx = m.x - st.movingElement.lastMx;
        const dy = m.y - st.movingElement.lastMy;
        translateElement(el, dx, dy);
        st.movingElement.lastMx = m.x;
        st.movingElement.lastMy = m.y;
        env.repaint();
      }
      return;
    }
    const dragStart = st.planDragStart as unknown as PlanDragStartX | null;
    if (dragStart) {
      dragStart.curMx = m.x;
      dragStart.curMy = m.y;
      env.repaint();
      return;
    }
    // v495: door placement — snap the opening length as the cursor slides
    // along the wall the first click landed on.
    if (effectiveTool(env) === 'door' && st.doorDraft) {
      const d = st.doorDraft;
      let cur = (m.x - d.ax) * d.ux + (m.y - d.ay) * d.uy;
      cur = Math.max(0, Math.min(d.L, cur));
      const raw = cur - d.startT;
      const sign = raw >= 0 ? 1 : -1;
      const avail = sign > 0 ? d.L - d.startT : d.startT;
      d.len = doorSnapLen(raw, avail);
      d.endT = d.startT + sign * d.len;
      env.repaint();
      return;
    }
    // v495: Shape Builder — highlight the empty cell under the cursor.
    // TODO-3b2: cellAtPoint hook; no highlight when absent.
    if (effectiveTool(env) === 'room') {
      const cell = env.cellAtPoint ? env.cellAtPoint(m.x, m.y) : null;
      st.hoveredCellRing = cell && !cellOccupiedByRoom(env, cell) ? cell : null;
    }
    if (
      effectiveTool(env) === 'room' ||
      effectiveTool(env) === 'wall' ||
      effectiveTool(env) === 'direct' ||
      effectiveTool(env) === 'select' ||
      effectiveTool(env) === 'measure'
    ) {
      env.repaint(); // refresh hover preview / vertex highlights / handle hover
    }

    // v495: hover-cursor feedback for the select tool — only in idle hover.
    if (
      !st.planHandMode &&
      !st.movingElement &&
      !scr(st).transform &&
      !st.grabbedVertex &&
      !st.wallPenDrag &&
      !st.planDragStart
    ) {
      const r2 = canvas.getBoundingClientRect();
      const cx2 = e.clientX - r2.left,
        cy2 = e.clientY - r2.top;
      const c = cursorForCanvasPoint(env, cx2, cy2);
      if (c) {
        canvas.style.cursor = c;
      } else {
        updateCursor(env);
      }
    }
  };

  const onMouseLeave = () => {
    // v495: do NOT clear planDragStart here — a brief exit mid-drag must
    // not cancel the pending stairs/door; mouseup handles cleanup.
    st.planHoverModel = null;
    st.hoveredCellRing = null; // v495
    st.penSnap = null; // v495
    st.cutHover = null; // v495
    env.repaint();
  };

  // ── Mouseup: commit drags + dragged stairs ─────────────────────────
  const onMouseUp = (e: MouseEvent) => {
    // v495: end Alt+drag view rotation.
    if (st.viewRotDrag) {
      st.viewRotDrag = null;
      canvas.style.cursor = '';
      return;
    }
    // v495: end hand-tool pan.
    if (st.planPanLastCx !== null) {
      st.planPanLastCx = null;
      st.planPanLastCy = null;
      canvas.style.cursor = st.planHandMode ? 'grab' : '';
      return;
    }
    const m = getModel(e);
    // v495: pen-tool anchor commit (with optional control arm).
    const penDrag = st.wallPenDrag as unknown as WallPenDragX | null;
    if (penDrag) {
      const anchor = { x: penDrag.mx, y: penDrag.my };
      const outX = penDrag.dragged ? penDrag.handleMx : null;
      const outY = penDrag.dragged ? penDrag.handleMy : null;
      const penLast = st.wallPenLast as WallPenLastX | null;
      if (penLast) {
        // Commit a wall segment from the previous anchor to this anchor.
        // c1 = previous anchor's out handle. c2 = mirror of this anchor's
        // drag (the drag is the OUT direction; the IN handle is opposite).
        const wall: ElX = {
          type: 'wall',
          x1: penLast.x,
          y1: penLast.y,
          x2: anchor.x,
          y2: anchor.y,
        };
        if (st.wallKind && st.wallKind !== 'solid') wall.k = st.wallKind; // v495: wall library
        if (penLast.outX != null) {
          wall.c1x = penLast.outX;
          wall.c1y = penLast.outY;
        }
        if (penDrag.dragged) {
          const inH = mirror(
            penDrag.handleMx,
            penDrag.handleMy,
            anchor.x,
            anchor.y
          );
          wall.c2x = inH.x;
          wall.c2y = inH.y;
        }
        pushUndo(env); // v495: undo support
        const els = ELS(env);
        els.push(wall);
        env.commit();
      }
      st.wallPenLast = {
        x: anchor.x,
        y: anchor.y,
        outX,
        outY,
      } as unknown as PlanCanvasState['wallPenLast'];
      st.wallPenDrag = null;
      env.repaint();
      return;
    }
    // v495: transform commit — write the modified element back to storage.
    if (scr(st).transform) {
      env.commit();
      scr(st).transform = null;
      return;
    }
    // Direct vertex drag → save now
    if (st.grabbedVertex) {
      const mt = st.mergeTarget as unknown as MergeTargetX | null;
      if (mt) {
        moveGrabbedVertex(env, mt.x, mt.y); // v495: final weld
        if (mt.splitWall)
          // v495: T-junction split
          splitWallAt(env, mt.splitWall.elIdx, mt.x, mt.y);
      }
      env.commit();
      st.grabbedVertex = null;
      st.mergeTarget = null;
      return;
    }
    // Whole-element move → save now
    if (st.movingElement) {
      env.commit();
      st.movingElement = null;
      // Legacy v691 rebuilt the true-3D layer here (_p3dBuild) — 3b is
      // pure 2.5D, so nothing to rebuild.
      env.repaint();
      return;
    }
    // v495: stairs OR door drag → finalise. After committing either shape,
    // switch back to Select and highlight the new element.
    const dragStart = st.planDragStart as unknown as PlanDragStartX | null;
    if (dragStart) {
      const s = dragStart;
      st.planDragStart = null;
      const els = ELS(env);
      const dragDist = Math.hypot(m.x - s.cx, m.y - s.cy);
      let newIdx = -1;
      if (st.activeTool === 'stairs') {
        if (dragDist < 0.3) {
          env.repaint();
          return;
        }
        pushUndo(env);
        els.push({
          type: 'stairs',
          x1: s.cx,
          y1: s.cy,
          x2: m.x,
          y2: m.y,
          kind: st.stairKind,
          steps: st.stairSteps,
          rise: st.stairRise,
          width: st.stairWidth,
          railKind: st.stairRail,
          railSplit: st.stairRailSplit,
          railSides: Object.assign({}, st.stairRailSides),
          flip: st.stairFlip,
          color: st.stairColor || undefined,
          opacity: st.stairOpacity,
        });
        newIdx = els.length - 1;
      } else if (st.activeTool === 'door') {
        pushUndo(env);
        // v495: drag distance IS the radius (0.4 m floor so a plain click
        // still gives a usable door); rotation from the drag direction.
        const radius = Math.max(0.4, Math.min(3, dragDist));
        const rotation =
          dragDist > 0.05 ? Math.atan2(m.y - s.cy, m.x - s.cx) : 0;
        els.push({ type: 'door', x: s.cx, y: s.cy, radius, rotation });
        newIdx = els.length - 1;
      } else {
        env.repaint();
        return;
      }
      env.commit();
      // v495: auto-select the new element + return to Select tool. Inlined
      // (not activateTool) because activateTool clears selection by design
      // — but we WANT the new element selected.
      if (newIdx >= 0) {
        st.activeTool = 'select';
        // Legacy toggled the tool-button classes here — controller UI now.
        st.roomDraftPoints = [];
        st.wallPenLast = null;
        st.wallPenDrag = null;
        st.grabbedVertex = null;
        st.movingElement = null;
        scr(st).transform = null;
        setSel(env, newIdx);
        st.lastSelectedVertex = null;
        updateCursor(env);
      }
      env.repaint();
    }
  };

  // ── Double-click ──────────────────────────────────────────────────
  const onDblClick = () => {
    if (env.promptOpen?.()) return; // v598 guard (see onMouseDown)
    // v595: double-click closes the current area measurement.
    if (effectiveTool(env) === 'measure' && st.measurePoints.length >= 3) {
      st.measureDone = true;
      env.repaint();
    }
    // v691: double-clicking a selected camera opens its PTZ/settings panel
    // pre-filled — explicit gesture, works in any mode.
    if (st.selectedElIdx >= 0) {
      const els = ELS(env);
      const el = els[st.selectedElIdx];
      if (el && el.type === 'camera') {
        // TODO-3b2: legacy _openPromptForExistingCamera(idx, el) — routed
        // through the prompt hook; editIdx rides along for 3b2.
        env.openPrompt?.({
          kind: 'camera',
          x: el.x as number,
          y: el.y as number,
          editIdx: st.selectedElIdx,
        } as { kind: string; x: number; y: number });
      }
    }
  };

  // v495: wheel zoom anchored to cursor. Sensitivity 1.04 per tick —
  // trackpad swipes piled too many events up at 1.07 and overshot.
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    const cx = e.clientX - r.left,
      cy = e.clientY - r.top;
    const factor = e.deltaY < 0 ? 1.04 : 1 / 1.04;
    zoomAt(env, cx, cy, factor);
  };

  // ── Keyboard (legacy _attachEditorKeyboard, window-level) ──────────
  // v495 — robust check for editor visibility: offsetParent === null when
  // any ancestor has display:none.
  const isEditorOpen = () => canvas.offsetParent !== null;
  // v495: don't trigger tool shortcuts while typing in a field.
  const isEditorInputFocused = () => {
    const el = canvas.ownerDocument.activeElement;
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  };

  const onKeyDown = (e: KeyboardEvent) => {
    // Always track Cmd / Ctrl regardless of editor state — so the
    // temporary direct-selection trigger works the moment it opens.
    if ((e.key === 'Meta' || e.key === 'Control') && !st.cmdHeld) {
      st.cmdHeld = true;
      updateCursor(env);
      env.repaint();
    }

    if (!isEditorOpen()) return;
    if (isEditorInputFocused()) return;
    // v598 guard: destructive keys must not edit under an open prompt —
    // undo/redo/delete/tool switches all mutate the drawer's target
    if (env.promptOpen?.()) return;

    // v495: Cmd/Ctrl + Z = undo, + Shift = redo (or Cmd+Y). Handled BEFORE
    // the modifier early-return so it's not blocked.
    if ((e.metaKey || e.ctrlKey) && (e.key === 'z' || e.key === 'Z')) {
      e.preventDefault();
      if (e.shiftKey) redo(env);
      else undo(env);
      return;
    }
    if ((e.metaKey || e.ctrlKey) && (e.key === 'y' || e.key === 'Y')) {
      e.preventDefault();
      redo(env);
      return;
    }

    // Escape — cancel from outermost to innermost.
    if (e.key === 'Escape') {
      e.preventDefault();
      // TODO-3b2: legacy first closed the open prompt panel (_closePrompt).
      if (scr(st).transform) {
        scr(st).transform = null;
        env.repaint();
        return;
      }
      if (st.wallPenDrag) {
        st.wallPenDrag = null;
        env.repaint();
        return;
      }
      if (st.doorDraft) {
        st.doorDraft = null;
        env.repaint();
        return;
      }
      if (st.measurePoints.length) {
        st.measurePoints = [];
        st.measureDone = false;
        env.repaint();
        return;
      }
      if (st.roomDraftPoints.length) {
        st.roomDraftPoints = [];
        env.repaint();
        return;
      }
      if (st.wallPenLast) {
        st.wallPenLast = null;
        env.repaint();
        return;
      }
      if (st.lastSelectedVertex) {
        st.lastSelectedVertex = null;
        env.repaint();
        return;
      }
      if (st.selectedElIdx >= 0) {
        setSel(env, -1);
        env.repaint();
        return;
      }
      return;
    }

    // Arrow-key nudge — whenever a vertex is "selected" via Direct mode
    // (or while Cmd is held). Shift = 1m step, default = 0.1m.
    if (st.lastSelectedVertex && effectiveTool(env) === 'direct') {
      const step = e.shiftKey ? 1.0 : 0.1;
      let dx = 0,
        dy = 0;
      if (e.key === 'ArrowLeft') dx = -step;
      if (e.key === 'ArrowRight') dx = step;
      if (e.key === 'ArrowUp') dy = step; // +Y in model = up
      if (e.key === 'ArrowDown') dy = -step;
      if (dx || dy) {
        e.preventDefault();
        nudgeLastSelectedVertex(env, dx, dy);
        return;
      }
    }

    // Space → hand tool (hold + drag to pan)
    if (e.code === 'Space' && !st.planHandMode) {
      st.planHandMode = true;
      updateCursor(env);
      e.preventDefault();
      return;
    }

    // Delete selected element
    if (
      (e.key === 'Delete' || e.key === 'Backspace') &&
      st.selectedElIdx >= 0
    ) {
      e.preventDefault();
      pushUndo(env); // v495
      const els = ELS(env);
      els.splice(st.selectedElIdx, 1);
      env.commit();
      setSel(env, -1);
      st.lastSelectedVertex = null;
      env.repaint();
      return;
    }

    // v495: F = flip the selected door's swing (hinge end + side, 4 states)
    if (e.code === 'KeyF' && st.selectedElIdx >= 0) {
      const els = ELS(env);
      const el = els[st.selectedElIdx];
      if (el && el.type === 'door') {
        e.preventDefault();
        pushUndo(env);
        el.sw = ((el.sw || 0) + 1) % 4;
        env.commit();
        env.repaint();
        return;
      }
    }

    // v495: G = toggle the selected door's swing ANGLE (90 ↔ 180)
    if (e.code === 'KeyG' && st.selectedElIdx >= 0) {
      const els = ELS(env);
      const el = els[st.selectedElIdx];
      if (el && el.type === 'door') {
        e.preventDefault();
        pushUndo(env);
        el.ang = el.ang === 180 ? 90 : 180;
        env.commit();
        env.repaint();
        return;
      }
    }

    // v495: R = rotate selected furniture by 15° (Shift = counter-clockwise)
    if (e.code === 'KeyR' && st.selectedElIdx >= 0) {
      const els = ELS(env);
      const el = els[st.selectedElIdx];
      if (el && el.type === 'furniture') {
        e.preventDefault();
        pushUndo(env);
        el.rot =
          ((((el.rot || 0) + (e.shiftKey ? -15 : 15)) % 360) + 360) % 360;
        env.commit();
        env.repaint();
        return;
      }
      // v495: R also rotates a selected room (shape + label follow)
      if (el && el.type === 'room' && el.ring && el.ring.length >= 3) {
        e.preventDefault();
        pushUndo(env);
        let cx = 0,
          cy = 0;
        for (const p of el.ring) {
          cx += p[0];
          cy += p[1];
        }
        cx /= el.ring.length;
        cy /= el.ring.length;
        rotateElement(el, ((e.shiftKey ? -15 : 15) * Math.PI) / 180, cx, cy);
        env.commit();
        env.repaint();
        return;
      }
    }

    // Zoom keys
    if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      zoomCenter(env, 1.25);
      return;
    }
    if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      zoomCenter(env, 0.8);
      return;
    }
    if (e.key === '0') {
      e.preventDefault();
      fitPlan(env);
      return;
    }

    // Tool shortcuts — single letter, no modifiers. e.code so the physical
    // key is what matters (works on any keyboard layout).
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const map: Record<string, string> = {
      KeyV: 'select',
      KeyA: 'direct',
      KeyP: 'wall',
      KeyD: 'door',
      KeyS: 'stairs',
      KeyC: 'cut', // v495: scissors (was camera)
      KeyM: 'room',
      KeyK: 'camera', // v495: camera moved to K
      KeyE: 'erase',
      KeyT: 'measure',
      KeyB: 'furniture', // v495: furniture tool
    };
    const tool = map[e.code];
    if (tool) {
      e.preventDefault();
      activateTool(env, tool);
    }
  };

  const onKeyUp = (e: KeyboardEvent) => {
    if (e.key === 'Meta' || e.key === 'Control') {
      st.cmdHeld = false;
      updateCursor(env);
      env.repaint();
    }
    if (e.code === 'Space') {
      st.planHandMode = false;
      st.planPanLastCx = null;
      st.planPanLastCy = null;
      updateCursor(env);
    }
  };

  // If the page itself loses focus (Cmd+Tab away), release modifiers.
  const onBlur = () => {
    st.cmdHeld = false;
    st.planHandMode = false;
    st.planPanLastCx = null;
    st.planPanLastCy = null;
    updateCursor(env);
  };

  canvas.addEventListener('mousedown', onMouseDown);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mouseleave', onMouseLeave);
  canvas.addEventListener('mouseup', onMouseUp);
  canvas.addEventListener('dblclick', onDblClick);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  return () => {
    canvas.removeEventListener('mousedown', onMouseDown);
    canvas.removeEventListener('mousemove', onMouseMove);
    canvas.removeEventListener('mouseleave', onMouseLeave);
    canvas.removeEventListener('mouseup', onMouseUp);
    canvas.removeEventListener('dblclick', onDblClick);
    canvas.removeEventListener('wheel', onWheel);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
  };
}
