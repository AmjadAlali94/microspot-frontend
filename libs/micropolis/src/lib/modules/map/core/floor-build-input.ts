import { BuildingModel } from './models/building.model';
import { P3dBuildInput, PlanEl } from './p3d-build';
import { floorCutRings } from './p3d-stairs';
import {
  FloorPoly,
  buildPerimeterWallsFor,
  closestOnSeg,
  floorPolygonsFor,
  signedArea,
  subtractDoorsFromWall,
  wallToPolyline,
} from './plan-geometry';

export type FloorBuildInput = Omit<
  P3dBuildInput,
  'badgeTexNorm' | 'badgeTexSel'
>;

// v617/v628 ghost-eye state — window-shared EXACTLY like legacy
// (`window._hiddenGhostFloors = window._hiddenGhostFloors || new Set()`,
// dash-building3d.js 654–655) so the 2.5D editor's eye toggles and the 3D
// viewer's ghost build read one session-scoped Set (never persisted; keys
// are absolute floor numbers, stale non-adjacent entries are harmless —
// adjacency is re-tested at build time).
const _w = (typeof window !== 'undefined' ? window : {}) as {
  _hiddenGhostFloors?: Set<number>;
};
_w._hiddenGhostFloors = _w._hiddenGhostFloors || new Set<number>();
export const hiddenGhostFloors: Set<number> = _w._hiddenGhostFloors;

/** Assemble the P3dController build input for one floor of a building —
 *  the legacy `_p3dBuild` context prep (floor slab polys, cut rings,
 *  perimeter walls, ±1 ghost floors — v615/v617). Shared by the plan-editor
 *  viewer and the «Look inside» overlay; the caller decides whether the
 *  ghost floors are included (legacy `hideGhosts`, v1099). */
export function assembleFloorInput(
  model: BuildingModel,
  floorEls: (f: number) => PlanEl[],
  floor: number,
  includeGhosts: boolean,
  opts?: {
    selectedIdx?: number | null;
    draft?: PlanEl | null;
    /** floors whose ±1 ghost must be skipped (legacy _hiddenGhostFloors
     *  check in _p3dBuild, js 12514–12522) — pass `hiddenGhostFloors`. */
    hiddenGhosts?: Set<number> | null;
  }
): FloorBuildInput {
  const polysFor = (f: number) =>
    floorPolygonsFor(
      model.polys as FloorPoly[],
      f,
      model.maxH,
      model.floorCount
    );
  const els = floorEls(floor);
  const polys = polysFor(floor);
  const floorH = model.maxH / Math.max(model.floorCount, 1);
  const ghosts: FloorBuildInput['ghosts'] = [];
  if (includeGhosts) {
    const hidden = opts?.hiddenGhosts;
    if (floor > 1 && !(hidden && hidden.has(floor - 1)))
      ghosts.push({
        yOffset: -floorH,
        els: floorEls(floor - 1),
        polys: polysFor(floor - 1),
      });
    if (floor < model.floorCount && !(hidden && hidden.has(floor + 1)))
      ghosts.push({
        yOffset: +floorH,
        els: floorEls(floor + 1),
        polys: polysFor(floor + 1),
      });
  }
  return {
    els,
    selectedIdx: opts?.selectedIdx ?? null,
    draft: opts?.draft ?? null,
    floorPolys: polys,
    cutRings: floorCutRings(els as Parameters<typeof floorCutRings>[0]),
    perimeterWalls: buildPerimeterWallsFor(polys),
    ghosts,
    helpers: {
      wallToPolyline,
      subtractDoorsFromWall,
      closestOnSeg,
      signedArea,
    },
  };
}
