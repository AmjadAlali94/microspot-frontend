# STEP A — Decomposition: map universe, sub-run 2 → building panel + 3D stage

> §16 gate artifact, 2026-07-11. Extends `DECOMPOSITION.md` (§0 boundary map row 2).
> Legacy sources: map-main.js 1497–3231 (`_bldp*` panel, `_bldStage*` stage, `_drBld*`
> drawer mode), dash-building3d.js 2077–2584 (`_bldHomeModel`, `_homeGhostRoads`,
> `_fv*` floor view, `_bldFxValues`), buildings-3d.js 1092–1283 (`_queryBuildingFeaturesAt`
> / `_queryBuildingAndSurroundings`), map.css 1430–1808. Spec-of-record = the legacy
> behaviour as finalized across v1072–v1110 (CLAUDE.md §16): the right panel is
> INVISIBLE until the stage animation lands and lives INSIDE the stage (v1110
> `.open:not(.stage-on)` rule); the left drawer joins the stage in building mode
> (v1091/v1110); transitions preserve the exact viewpoint (memory rule).

## 1. UI concerns → Angular artifacts

| # | Legacy concern (source) | Target artifact | Notes |
|---|---|---|---|
| 1 | Badge/3D-building click → easeTo glide (480ms, away-check, keep pitch/bearing — v1078/v1089) → stage opens on moveend; early footprint-query kick during flight | `MapShellController.openBuilding(gId)` → hands off to the stage controller | replaces the sub-run-1 toast (D7 retires) |
| 2 | Footprint model loader: `_queryBuildingFeaturesAt(lng,lat,noFly)` with tile-settle retry + grouping + `expandToAllTilePieces`, saved height/floor overrides, per-building cache (`_bldHomeModel`, dash 2077–2177) | `core/building-query.ts` (framework-free port of the query helpers) + `BuildingModelService` (feature service: cache + overrides + floors derivation) | grouping/turf pieces already ported for hover — reuse |
| 3 | Full-screen stage: pose-matched Three scene (`getFreeCameraOptions` position/altitude + center + map fov), ACES renderer, studio lights + fog + ground, 0.32s dissolve in/out, orbit drag + wheel zoom (cap fixed from initial pose), close → dispose + reopen-cancels-dispose guard (v1093) (`_bldStageEl/Open/Close/Dispose`, 2299–2374 + 3021–3231) | `core/building-stage.controller.ts` (framework-free, Three imported from npm `three` like robots) | canvas host inside `.map-screen`; `.stage-on` class drives CSS |
| 4 | Clay recipe from the dashboard viewer's SAVED FX settings: `_bldFxValues` (localStorage `microspot_fx_settings_v699` + `FX_DEFAULTS`), closed-ring corner rounding + bevel (v1075 open-ring fix), merged geometry, gold focus building + HSL ghosts (2804–2921) | `core/fx-values.ts` (FX_DEFAULTS + resolver, key VERBATIM) + geometry builders inside the stage controller | Amjad's tuned FX carry over automatically |
| 5 | Ghost city radial rise: fresh `queryRenderedFeatures` per open (cap 400, exclude focus + its tile copies), each neighbour its own mesh buried underground, riseDelay i×8ms from centre, scale-y + opacity 0→targetOp ease-in-out after 200ms (v1076/v1077, 2922–3020) | stage controller ghosts section | focus building never moves (continuity anchor) |
| 6 | Ghost roads: flat ribbons around the building — primary from the bundled roads geometry (±700m prefilter, real widths from meta/HW table, wizard blue `#3D75F4`/`#7EA8FF`), silent skip on failure (v1095/v1099, dash 2179–2290) | stage controller roads section fed by `GeoDatasetsService.loadRoads()` | F3 flags the 43MB lazy load |
| 7 | In-stage floor elements: gold slab (FX slab colour, X-ray depthTest:false renderOrder 24–26, v1098), partitions (walls white / rooms blue / stairs amber) from plan elements, camera dots X-ray (selected gold + FOV fan, red heading arrows v1095), badge sprites from `buildBadgeImage` (async textures v1096), raycast static-click ≤6px → select + play (`_bldStageSetFloor`, 2470–2672) | stage controller floor section | plan+footprint share the editor-session origin (v1073 invariant) |
| 8 | Inline live card above a camera dot: pcl-* card, reprojected every frame, MJPEG via `/start`+`/feed` / YouTube iframe / no-stream, close on X / floor switch / stage close, `/stop` NEVER for reused (v1092) | `core/stage-live-card.ts` (manual projection; stream lifecycle shares the live-popup generation-token pattern) | |
| 9 | Right panel `#bld-home-panel` INSIDE the stage only (v1110 timing rule): hero (name + count line + height gold / m² glass chips), FACILITIES above FLOORS (amber empty-state note), FLOORS rows (letter + 56×34 mini thumbnail + count chip + gold active), SELECTED FLOOR card: map-bearing-oriented plan SVG (rotate + Y-flip, compass, facility-tinted rooms + readable names, numbered glass cam pins + FOV cones, footprint boundary rings v1095, floor pills + gold «Look inside» v1099), 4-col stats, where-line (1497–2123) | `BuildingPanelComponent` (smart) + `PanelFloorsComponent`/`PanelSelectedFloorComponent` (dumb) + `core/plan-svg.ts` builder | mini 3D model of v1072 was RETIRED from the panel by v1095 layout (left column hidden in stage) — not ported |
| 10 | Drawer building mode: drawer shell turns transparent stage skin (fixed 308px, header/toolbar/search/count hidden), identity card + ALL floors with their cameras (`bldp-frow`/`bldp-cam` classes), cam click = floor switch + gold select everywhere + play, exit restores the prior drawer state EXACTLY (`_drBld*`, 2375–2469) | `DrawerBuildingModeComponent` + `stageMode` state in `MapDrawerStore` | |
| 11 | Stage chrome: hero card bottom-centre (round X above, building icon gold plate, one-shot shine v1081), top/bottom screen gradients (v1082), HUD widgets slide out / zoom shifts / drawer transition (v1079 CSS), boundaries/popups closed on entry | CSS port (map.css 1430–1808, `body:has` → `.map-screen.stage-on`) + small template bits in `MapShellComponent` | |
| 12 | «Look inside» floor view (`_fv*`, v1097–v1099) — reuses the plan EDITOR's true-3D builder (`_p3dBuild` swap trick) | **DEFERRED to sub-run 3** (it IS the editor pipeline); the gold button shows the honest next-stage toast | F2 |

## 2. State & services

- `BuildingStageStore` (signals): `stage` (closed/opening/open), `gId`, `floor`, `selIdx`, `model` ready-state — drives panel + drawer mode + stage floor sync (one `sync()` fan-out like legacy `_bldpSync`).
- `BuildingModelService` (root): per-gId model cache (footprint rings, parts, height, floors), saved height/floor overrides (localStorage keys verbatim from the dashboard viewer), floors derivation.
- Reuse: `CameraStoreService.getPlans()` (plan elements: walls/rooms/stairs/cameras with x/y/rotation/fov/range/ring/facility), `GeoDatasetsService` (building meta + roads), badge assets, live-popup lifecycle patterns.

## 3. Dependencies

- `three@^0.160.1` already installed (robots imports it from npm) — the stage imports the same way. Legacy used r149-era APIs; the port adapts to 0.160 (sRGB/color-management renamed props — build-time check).
- No new engine endpoints: `/start`, `/feed`, `/stop` (reused rule) only.

## 4. Contracts the port MUST encode

1. Pose-match: Three camera = map free-camera position/altitude + map centre look-at + map fov — the map dissolves, buildings stay put (memory: transitions preserve the viewpoint; Amjad rejects invented moves).
2. FX storage key `microspot_fx_settings_v699` VERBATIM + FX_DEFAULTS as the fallback — his tuned look carries over.
3. Plan/footprint shared origin (v1073): elements transform (east−cx, h, −(north−cy)) — no re-derivation.
4. Rounding runs on CLOSED rings only (v1075 fix: close before rounding or squares lose a corner).
5. Stage close is deferred-dispose (450ms) with a cancel-on-reopen guard (v1093 crash fix).
6. Inline card + any engine worker: `/stop` never for `reused` (v1046) + generation token (gate-1 review pattern).
7. Plan SVG orientation = map bearing rotation + Y-flip + compass needle (v1072); cones use editor rotation convention (clockwise from north).
8. `updateMatrixWorld` immediately after building floor elements (v1092 — raycast vs stale matrices under rAF shims).

## 5. Flagged decisions (for the gate)

| # | Decision | Status |
|---|---|---|
| F1 | Two verified checkpoints: **2a stage core** (glide→dissolve, clay+ghost city+roads, floor slab/partitions/dots, hero card, close, widgets slide, drawer building mode) then **2b right panel** (hero/facilities/floors/selected-floor plan + inline live card + raycast select wiring) | proposed |
| F2 | «Look inside» floor view deferred to sub-run 3 (it reuses the plan editor's 3D builder verbatim) — gold button shows the honest toast until then | **CLOSED in 3a** — `FloorViewOverlayComponent` live on the stage button (see MIGRATION-STATUS gate-3 row) |
| F3 | Stage ghost roads need the roads geometry (43MB, lazy on first stage open, cached after; legacy had it in memory from boot). Load lazily + silent-skip while loading — roads appear from the second open (or moments after the first). Alternative (defer roads entirely to a later polish) available if the load feels heavy | proposed |
| F4 | The v1072 mini 3D model inside the panel is NOT ported — v1095+ layout retired it visually (left column hidden during stage; panel lives only inside the stage per v1110). The stage itself is the 3D view | proposed |
| F5 | Dummy-fleet tower journeys (`_dmOpenTower` full-Micropolis-journey + synthetic plans) stay OUT (sub-run 4); real-store buildings only | proposed |

## 6. CSS

Port map.css 1430–1808 (`.bldp-*` panel incl. `.open:not(.stage-on)` timing rule, `#bld-3d-stage`/`.bld-stage-*`, `.drawer.stage-bld`/`.drbld-*`, `.stage-cam-live`) — skip `.bldfv-*` (F2). Convert `body:has(...)` widget-slide rules (v1079/v1082) to `.map-screen.stage-on` equivalents; ids → classes.
