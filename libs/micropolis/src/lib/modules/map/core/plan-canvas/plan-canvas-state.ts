import { PlanElement } from '../../../camera-wizard/core/models/camera.model';
import { FloorPoly } from '../plan-geometry';

// Shared state + environment contract of the 2.5D plan-canvas editor —
// checkpoint 3b. Field-for-field port of the legacy module-level editor
// state (dash-building3d.js ~642–776, 3684–3695, 4875–4910, 7583–7678).
// The controller owns ONE instance; the render module and the interaction
// module both read/write it through the PlanEnv they receive.

export const WALL_HEIGHT_2D_M = 2.8; // 2.5D extrusion (p3d uses 3)
export const WALL_THICKNESS_2D_M = 0.3;
export const SHADOW_OFS_X = 1.15;
export const SHADOW_OFS_Y = 1.15;
export const TILT_MAX = (80 * Math.PI) / 180;
export const UNDO_LIMIT = 80;
export const ROOM_DEFAULT_COLOR = '#e0a500';
export const STAIR_DEFAULTS = {
  kind: 'straight',
  steps: 12,
  rise: 2.8,
  width: 1.2,
  railKind: 'rail',
};

export interface UndoEntry {
  gId: string;
  floor: number;
  snapshot: PlanElement[];
}

export interface PlanCanvasState {
  /* tool + per-tool options */
  activeTool: string; // wall|select|direct|door|stairs|room|camera|measure|cut|furniture
  wallKind: string; // 'solid' | 'glass' | 'hidden'
  furnKind: string;
  doorSwing: number;
  doorAngle: number;
  stairKind: string;
  stairSteps: number;
  stairRise: number;
  stairWidth: number;
  stairRail: string;
  stairRailSplit: boolean;
  stairFlip: boolean;
  stairRailSides: Record<string, string>;
  stairColor: string;
  stairOpacity: number;
  floorColorHex: string;
  roomHatchWidth: number;
  roomHatchGap: number;

  /* draft / drawing */
  roomDraftPoints: Array<[number, number]>;
  hoveredCellRing: number[][] | null;
  measurePoints: Array<[number, number]>;
  measureDone: boolean;
  doorDraft: {
    ax: number;
    ay: number;
    ux: number;
    uy: number;
    L: number;
    startT: number;
    endT: number;
    len: number;
  } | null;
  planHoverModel: { x: number; y: number } | null;
  wallPenLast: { x: number; y: number } | null;
  wallPenDrag: {
    mx: number;
    my: number;
    handleMx: number;
    handleMy: number;
  } | null;
  penSnap: {
    x: number;
    y: number;
    splitWall: { elIdx: number } | null;
  } | null;
  mergeTarget: { x: number; y: number } | null;
  cutHover: { elIdx: number; x: number; y: number } | null;

  /* selection / manipulation */
  selectedElIdx: number; // -1 = none
  grabbedVertex: { elIdx: number; kind: string; vertIdx: number } | null;
  lastSelectedVertex: { elIdx: number; kind: string; vertIdx: number } | null;
  movingElement: { elIdx: number; lastMx: number; lastMy: number } | null;
  cmdHeld: boolean; // Cmd/Ctrl = temporary Direct override
  planDragStart: { cx: number; cy: number } | null;

  /* zoom / pan / projection */
  planScale: number; // px per metre
  planOriginX: number;
  planOriginY: number;
  planFitScale: number;
  planFitOriginX: number;
  planFitOriginY: number;
  planHandMode: boolean; // Space held
  planPanLastCx: number | null;
  planPanLastCy: number | null;
  viewRotation: number; // yaw rad, 0 = north up
  viewTilt: number; // rad, 0 = flat top-down, clamped TILT_MAX
  viewRotDrag: {
    sx: number;
    sy: number;
    startYaw: number;
    startTilt: number;
  } | null;

  /* undo */
  undoStack: UndoEntry[];
  redoStack: UndoEntry[];

  /* render caches (per-frame / per-floor) */
  wallEndpointMap: Map<string, Array<{ idx: number; end: string }>> | null; // end = 'A'|'B'
  cellCache: { sig: string | null; cells: number[][][] };
  shadowCanvas: HTMLCanvasElement | null;
}

export function createPlanCanvasState(): PlanCanvasState {
  return {
    activeTool: 'wall',
    wallKind: 'solid',
    furnKind: 'desk',
    doorSwing: 0,
    doorAngle: 90,
    stairKind: STAIR_DEFAULTS.kind,
    stairSteps: STAIR_DEFAULTS.steps,
    stairRise: STAIR_DEFAULTS.rise,
    stairWidth: STAIR_DEFAULTS.width,
    stairRail: STAIR_DEFAULTS.railKind,
    stairRailSplit: false,
    stairFlip: false,
    stairRailSides: {},
    stairColor: '',
    stairOpacity: 1,
    floorColorHex: '#8D8D8D',
    roomHatchWidth: 0.05,
    roomHatchGap: 0.3,
    roomDraftPoints: [],
    hoveredCellRing: null,
    measurePoints: [],
    measureDone: false,
    doorDraft: null,
    planHoverModel: null,
    wallPenLast: null,
    wallPenDrag: null,
    penSnap: null,
    mergeTarget: null,
    cutHover: null,
    selectedElIdx: -1,
    grabbedVertex: null,
    lastSelectedVertex: null,
    movingElement: null,
    cmdHeld: false,
    planDragStart: null,
    planScale: 1,
    planOriginX: 0,
    planOriginY: 0,
    planFitScale: 1,
    planFitOriginX: 0,
    planFitOriginY: 0,
    planHandMode: false,
    planPanLastCx: null,
    planPanLastCy: null,
    viewRotation: 0,
    viewTilt: 0,
    viewRotDrag: null,
    undoStack: [],
    redoStack: [],
    wallEndpointMap: null,
    cellCache: { sig: null, cells: [] },
    shadowCanvas: null,
  };
}

/**
 * Environment both editor modules receive: the state instance + the data
 * bridge the controller owns. `els()` returns the LIVE per-floor array
 * (single cached reference — in-place drag mutations persist between
 * renders, legacy `_floorElCache_*`); `commit()` persists it through the
 * camera store (mirror + debounced server push) and repaints.
 */
export interface PlanEnv {
  st: PlanCanvasState;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  gId: string;
  selectedFloor(): number;
  floorCount(): number;
  els(floor?: number): PlanElement[];
  floorPolys(floor?: number): FloorPoly[];
  commit(): void;
  repaint(): void;
  /** floor switch requested from inside the canvas (keyboard, pills). */
  setFloor(fl: number): void;
  /** 3b2 hooks — absent in 3b1, callers must no-op gracefully. */
  cellAtPoint?(mx: number, my: number): number[][] | null;
  openPrompt?(draft: {
    kind: string;
    ring?: number[][];
    x?: number;
    y?: number;
  }): void;
  /** selection changed (controller syncs any outside UI). */
  onSelectionChange?(idx: number): void;
  /** v598 _navOnly: true while a prompt/drawer is open — the canvas and
   *  destructive keys must not edit (stale editIdx corruption otherwise). */
  promptOpen?(): boolean;
}
