# STEP A — Decomposition: map universe, sub-run 3 → plan editor + «Look inside» floor view

> §16 gate artifact, 2026-07-11. Extends `DECOMPOSITION.md` §0 row 3. Legacy sources:
> `dash-building3d.js` ~618–12650 (dashboard 3D viewer, Building-Intel panel, 2.5D plan
> canvas, true-3D `p3d` floor editor, FX/Scene panels), `_fv*` floor view 2292–2568,
> `pages/map.html` 429–1005 (`#bld3d-view` + `#bld3d-plan-overlay` markup), dashboard.css
> `bld3d-*`/`bldi-*`/`fp` blocks. The 10-reader inventory (session 1) holds the verified
> block map; verbatim reads happen per checkpoint at build time (gate-1/2 discipline).
> Prereqs already shipped: `BuildingModelService` + `building-query.ts` + `fx-values.ts`
> + `plan-svg.ts`/`plan-mini.ts` + `CameraStoreService` plans writes (uid-first) +
> `StreamProbeService` + `three@0.160`.

## 1. UI concerns → Angular artifacts

| # | Legacy concern (dash-building3d ranges) | Target artifact |
|---|---|---|
| 1 | Viewer shell `openDashBuilding3D`/`close…` (8954–9229): resolve building by gId + saved height/floor overrides, clay body meshes + selected-floor slab + surroundings ghosts + rise-in (949–1021, 1067–1442), ortho frameCamera, placeholder until real features | `PlanViewerController` (framework-free, core/) hosted by `PlanEditorComponent` (smart) on child route `/map/plan-editor/:gId` |
| 2 | Building-Intel panel (1504–1997): camera counts, floor stack rows (mini SVGs), selected-floor widget, list⇄slider floor picker (persisted `microspot_floor_view`), facilities modal (2797–3038), insights | `ViewerIntelPanelComponent` + dumb rows — reuses `plan-svg.ts`/`plan-mini.ts` |
| 3 | RTSP test modal (1999–2075, 2586–2795): seed from element, probe/play via engine, SAVE url into the plan element (travels in plans doc) | `StreamTestModalComponent` — `StreamProbeService` (+ v1046 rule) + store write |
| 4 | 2.5D plan canvas (3479–7003 + 7952–8952): `renderPlan` master frame (footprint bands, stadium walls + miter + Gaussian shadows, doors as wall OPENINGS, stairs, furniture, room hatch + floor labels, iso depth-sort, grid, zoom/pan, yaw/tilt projection + `_badgeScreenPos`), `attachPlanHandlers` pointer wiring, vertex hit-test + shared-endpoint moves, undo/redo (80 snapshots/floor) + keyboard + cursor map, tool rail (v1052 horizontal), shape-builder cell tracer `_traceFloorCells` (gap-heal ≤0.6m), room/camera prompt `_openPrompt`/`_commitPrompt`, facility datalist, live pcl popover above selected camera | `PlanCanvasController` (framework-free — the biggest single port) + `EditorToolbarComponent` (dumb) + prompt as component; camera-prompt AI step REUSES the ported wizard pieces (G4) |
| 5 | True-3D floor editor `p3d` (10225–12650): renderer (ACES, PCFSoft, local clipping), env/grain textures, key-light placement + ortho sync + floor rise, wall library (box/caps/glass+frames/rails/door arcs), staircase system + floor-cut booleans, room hatch/void pit/reveal-below clipping, floor room labels, camera FOV visibility polygon (180-ray) + frustum cones, `_p3dSignature`/`_p3dBuild`/`_p3dRender`, ghost floors (±1 @0.18), enable/disable | `P3dController` (framework-free, core/) — shared by the editor 3D mode AND «Look inside» |
| 6 | «Look inside» `_fv*` (2292–2568, v1097–v1099): fullscreen read-only overlay over the STAGE — `P3dController` build with hide-ghosts toggle, floor pills, right-drag/Shift pan + orbit + wheel, 0.32s dissolve | `FloorViewOverlayComponent` — resolves gate-2 F2 (the stage's gold button goes live) |
| 7 | Scene + FX panels (9657–10156): ~30 sliders, keys VERBATIM (`microspot_fx_settings_v699` + scene-settings key) — the gate-2 stage reads the same store, so tuning here restyles the stage automatically | `EffectsPanelComponent`/`ScenePanelComponent` (dumb) over a small `FxStore` (signals wrapping fx-values.ts) |
| 8 | `mountMapForQuery` (8914–8952): legacy reparents the live #map invisibly to query footprints when the viewer opens directly | G3: the editor route owns a HIDDEN query-map instance (own mapboxgl.Map, style verbatim) used only when `BuildingModelService` has no cached model (deep link / direct open); stage/map entries pass the cached model |
| 9 | Plans store: readPlans/writePlans + `_PLAN_SEED` non-destructive seeding (618–639), rebuild mirror | `CameraStoreService` (exists) + seed port in `BuildingModelService` |

## 2. Checkpoints (G1)

- **3a — العارض والقراءة:** route + viewer (clay/slab/ghosts/rise) + Intel panel + floor picker + RTSP test modal + `P3dController` read-build + **«Look inside»** wired on the stage (F2 closed). Verify: open from stage button + deep link, floors switch everywhere, real Micropolis plans render in 3D.
- **3b — المحرر:** 2.5D canvas + tools + undo/prompt/commit + cell tracer + camera placement (wizard reuse, `updateIndoorCamera` uid-first) + wizard indoor entry navigates here (closes status deviation #13). May split 3b1 (draw/edit walls-rooms-doors) / 3b2 (stairs/furniture/tracer/camera-placement) at build time.

## 3. Contracts

1. Plans doc shape + editor-session origin invariant (v1073) — untouched pass-through; uid-first camera writes.
2. Storage keys VERBATIM: fx v699, scene settings, floor-view mode, height/floor overrides.
3. Doors are spans ON a wall — data stays whole; openings subtracted at draw time only.
4. `_badgeScreenPos` is THE projection helper for anything tracking badges (CLAUDE.md §13).
5. Ring rounding on CLOSED rings (v1075); merge-parts-by-height 1cm buckets + turf union.
6. Undo = 80-entry per-floor snapshots; tools clear draft state on switch (`_activateTool`).
7. Stream tests: `/stop` never for `reused`; generation-token lifecycle (gate-1 pattern).
8. three 0.160 adaptations (sRGB/colorManagement renames) — build-time check like gate 2.

## 4. Flagged decisions

| # | Decision | Status |
|---|---|---|
| G1 | Checkpoints 3a (viewer/read + Look inside) → 3b (editor/write; may split again) | proposed |
| G2 | The editor becomes a ROUTED screen `/map/plan-editor/:gId` (legacy lived inside the unmigrated dashboard page — excluded scope); entries: stage «Look inside» (overlay, no route), wizard indoor placement, deep link | proposed |
| G3 | Hidden query-map instance inside the editor route for direct opens (port of `mountMapForQuery` semantics without touching the home map) | proposed |
| G4 | The editor's add/edit-camera prompt REUSES the ported camera-wizard drawer + AI step + `updateIndoorCamera` — no re-port | proposed |
| G5 | The OLD in-modal building viewer (buildings-3d.js 615–1032) stays unported (dashboard-tab surface, superseded by the stage) | proposed |
| G6 | Legacy dead/diagnostic bits not ported: `_PLAN_SEED` baked drawings kept (real data), but height-scan tool, shield debug, editor console spam dropped | proposed |

## 5. CSS

dashboard.css `bld3d-*` (viewer/topbar/overlay/prompt/sliders) + `bldi-*` (Intel panel/floor rows/modals) + the v1052 horizontal tool rail block + `bldfv-*` from map.css 1754–1808 (Look inside). Scoped under the editor screen root (`ViewEncapsulation.None`, recordings precedent); ids → classes.
