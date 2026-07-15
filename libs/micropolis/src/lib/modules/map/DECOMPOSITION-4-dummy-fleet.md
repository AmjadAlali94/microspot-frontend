# STEP A — Decomposition: map universe, sub-run 4 → dummy fleet (150k cameras)

> §16 gate artifact, 2026-07-12. Legacy: the `_dm*` block (map-main.js 5718–6161 +
> hooks at 997/1019/2358/6192/6229/6474/6494/6505), `data/cameras-dummy.js`
> (1.2 MB, `window._DUMMY_CAMS`, 151,852 cams: 2,446 towers / roads / outdoor
> venues, seed-42 generator ships as-is — we do NOT regenerate), the `_noAi`
> contract (dashboard.js 1342). Reserved Angular seams already in place:
> DrawerTreeService.flatten() («Dummy-fleet records are NOT merged (sub-run 4)»),
> MapShellController («demo TREE/generator is NOT ported»), bigFleet >20,000
> already implemented in the drawer store/component (v1105 threshold).

## 1. UI concerns → Angular artifacts

| # | Legacy concern | Target artifact |
|---|---|---|
| 1 | Dataset load: script tag `window._DUMMY_CAMS` with onerror-null (optional dataset) | **`public/geo/cameras-dummy.json`** — the SAME payload minus the `window._DUMMY_CAMS =` wrapper (pure JSON, ~1.2 MB / ~326 KB gzip). Lazy cached-promise fetch (gate-6 geo idiom); fetch failure ⇒ empty fleet, app unaffected. NOT bundled (would blow the 1 MB initial budget) |
| 2 | `_dummyCams()` one-time expansion: packed bld/road/out rows → flat records with baked sector/district keys (`kS/kD` via `_ctPath`) + search haystack `q` + stream URL round-robin (`_dmStream`) + venue icons (`_dmVenueIcon`) | **`services/fleet.service.ts`** (root): `load(): Promise<TreeCamRecord[]>` expanding ONCE; keys via GeoIndexService.path(areaCode) (cached per area); building names via GeoDatasetsService.loadBuildings; record ids `dm-b-*/dm-r-*/dm-o-*`, `dummy:true`, `noAi` implied |
| 3 | Tree merge `_ctCams()` 6192: `out.concat(_dummyCams())` → group-by levels, search, counters all see one list; outdoor venues get icons at building level; bigFleet default depth 1 | `DrawerTreeService.flatten()` awaits/concats `FleetService` records (the reserved seam). Level defs already handle sector/district; extend the building-level def for outdoor venues (icon + place action). Counter + bigFleet come free (`cams.length`) |
| 4 | Map sources/layers `_dmInstallLayer` 6045–6161: `dm-cams` (cluster r55 mz16) + `dm-bld` (`clusterProperties sum`), cluster bubbles (network recipe verbatim, k-abbrev counts), `dm-bld-pt` probe, `dm-cams-pt(+probe)` badge-pin twins (badge-online, z-offset 15, occlusion 0.15/0), click handlers (cluster expand zoom, pin→open), 1.6 s install poll + style.load re-add | **`core/fleet-layers.ts`** (framework-free adjunct) installed from MapShellController after setupCameraNetwork; feature ids 1e6 (cams) / 2e6 (towers) — featureState-safe; road points carry `compass`+`fov:70` so the red heading wedge just works |
| 5 | Stems/occlusion hook (map-main 997/1019): `queryLayers.push('dm-cams-pt')` + probe at zoom ≥15.5 | Small MapShellController change: the stems redraw layer lists become extensible (fleet registers its pin+probe layer ids) |
| 6 | Tower chips `_dmBldPills` 5987: HTML `.bld-cluster` markers per viewport at zoom ≥16.05, from `queryRenderedFeatures(['dm-bld-pt'])`, cap 140, skip gIds owned by real cameras, per-frame tails via `_buildingTailPx` | fleet-layers manages its own marker pool re-using the controller's building-marker markup + an exposed `buildingTailPx` (or a shared helper extraction) |
| 7 | Plays: `_dmPlay` (tree) / `_dmOpenCam` (pin) → flyTo + the NORMAL pcl live popup with `{_noAi:true}` — dashboard 1342: noAi ⇒ plain YouTube iframe, NEVER POST /start | `openLivePopup` gains `opts.noAi` → skips the engine path entirely, straight to the iframe branch (the Angular popup currently ALWAYS tries /start for YouTube — must not for the fleet: engine-blind guarantee) |
| 8 | Tower journey: `_dmOpenTower` (chip/tree/extrusion click) → easeTo + home panel/stage with `_dmFlow`; `_dmSyntheticPlans` (deterministic ring per floor, cached, NEVER persisted); `_dmEnsurePlansWrap` merge: real plan wins / pure demo tower synthetic / stub plan MERGED (v1108); `_dmAnyBuilding` (v1107: ANY extruded building takes the journey); stage close also closes the panel for `_dmFlow` (2358) | Shell `onBuildingOpen` path reused. Synthetic plans live in FleetService as a READ-side merge exposed to the HOME surfaces only (building-panel, stage floor group, «Look inside») — **the plan EDITOR keeps reading the real store only** (editing synthetic = data corruption). `_dmFlow` equivalent: a stage-store flag so close tears the panel down |
| 9 | Legacy load guard: dataset optional (onerror null) | FleetService resolves `[]` on fetch/parse failure; every consumer already tolerates empty |

## 2. Checkpoints

- **4a — الداتا والشجرة:** dataset asset + FleetService expansion + tree/search/counter merge. Verify: counter ≈151,866, sectors-only default open (bigFleet), search hits dummy cams/venues by name/area, group-by levels group the fleet correctly, tree cam click flies + opens the iframe popup (noAi — zero engine requests, verified by a network probe).
- **4b — الخريطة والرحلة:** fleet-layers (clusters + bld clusters + pins + stems hook + tower chips) + tower journey (synthetic plans read-merge + stage flow + extrusion clicks) . Verify: cluster bubbles with true counts over the city, pin click plays, chips at high zoom with tails, chip/tree tower click opens the stage with synthetic floors/cameras, real Micropolis building keeps its REAL plans, editor unaffected, style switch survives (re-add guard), zero engine requests from any fleet surface.

## 3. Contracts

1. **Engine-blind by construction**: fleet records never enter CameraStoreService, never push to /cameras/state, never POST /start (noAi popup path). The ONLY server traffic they may cause is the YouTube iframe itself.
2. Synthetic plans are runtime-only — never written to the plans doc, never visible to the plan editor.
3. Feature ids: fleet cams from 1,000,000, towers from 2,000,000 (no camIdx collision).
4. bigFleet threshold 20,000 (already ported) — do not re-implement.
5. Cluster/badge/stem visual recipes verbatim from the controller's existing installs.
6. Dataset is optional: fetch failure degrades to the real-cameras-only app.

## 4. Flagged decisions

| # | Decision | Status |
|---|---|---|
| H1 | Dataset ships as `public/geo/cameras-dummy.json` (pure JSON, lazy fetch) — not a bundled module | proposed |
| H2 | Checkpoints 4a (data+tree) → 4b (map+journey) | proposed |
| H3 | Synthetic plans merge is READ-side only, exposed to home surfaces (panel/stage/Look-inside); editor sees real plans only | proposed |
| H4 | `openLivePopup` gains `noAi` option (engine-blind plays) — small shared change, road/real cameras unaffected | proposed |
| H5 | The v1107 «any extruded building opens the journey» lands with 4b (needs `_dmAnyBuilding` index over the full buildings dataset) | proposed |

## 5. CSS

The fleet reuses existing recipes wholesale: cluster bubbles = the controller's `clusters-*` paint values; tower chips = `.bld-cluster-*` (already ported in map-shell styles); popup = pcl card (already ported). Expected NEW css: none or near-none.
