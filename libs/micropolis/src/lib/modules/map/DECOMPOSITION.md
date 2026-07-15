# STEP A — Decomposition: map universe, sub-run 1 → feature `map` (MapShell + cameras drawer)

> §16 gate artifact. Source: exhaustive 10-reader inventory (block-level, all gates) over
> `scripts/map-main.js` (8,366 ln), `scripts/dash-building3d.js` (13,488 ln),
> `scripts/buildings-3d.js` (1,328 ln), `pages/map.html`, `styles/map.css`, plus first-hand
> reads of every sub-run-1 block and the live-popup block in `scripts/dashboard.js` (1177–1420).
> 2026-07-11. Stage 7 is ONE feature module (`modules/map/`) built over FOUR gated sub-runs;
> this document decomposes **sub-run 1** and records the whole-stage boundary map (§0).

## 0. Whole-stage boundary map (which legacy blocks belong to which sub-run)

| Sub-run (gate) | Legacy blocks (file: lines) |
|---|---|
| **1a MapShell** (this doc) | map-main 1–354 (boot/styles/labels/communities+sectors), 721–905 (coverage builders, badge assets), 907–1495 (stems overlay, setupCameraNetwork head, sources, building cluster badges), 3234–3845 (coverage gradients, cluster/badge layers, boundary layers, selectCamera, click wiring), 3868–3885 (net toggle), 4698–4787 (toggleAreaBoundary), 4861–4914 (HW_LABELS), 5044–5193 (clickRoadRow + selected-road layer), 8277–8366 (/status tick + engine banner); dashboard.js 1177–1420 (flyToCameraAndPlay + pcl live popup); buildings-3d.js 82–613 (3d-buildings layer install + gold hover/select) |
| **1b Cameras drawer** (this doc) | map-main 3847–3867 (rail search toggle + toggleDrawer), 4432–4485 (collapseAll), 5648–5716 + 6163–6610 (`_ct` real tree: state, group-by, flatten, recursive renderer, search renderer, delegated wiring), 7179–7217 (drawer resize), 7499–7638 (count row), 7640–7857 (search mode); dashboard.js `_camAreaPath` (sector/district mapper); map.html 119–184 (drawer shell) |
| 2 Building panel + 3D stage | map-main 1497–3231 (`_bldp*`, `_bldStage*`, `_drBld*`); dash-building3d 2077–2584 (`_bldHomeModel`, ghost roads, `_fv*` floor view, FX exports); map.css 1430–1808 |
| 3 Plan editor / dashboard 3D viewer | dash-building3d ~618–12650 (viewer, bldi panel, plan canvas, p3d true-3D editor, FX/scene panels); map.html 429–1005 |
| 4 Dummy fleet | map-main 5718–6161 (`_dm*` expansion, layers, tower pills, synthetic plans), 4917–5042 (outdoor selection — venues are dummy-fleet), `data/cameras-dummy.js`; map.css dm blocks |
| Never ported (dead/demo — D2) | demo TREE + generator (map-main 356–719, 3902–4430, 5195–5646), grid view (6612–7177), filter panel (7220–7493 + map.html 187–308), height scan (4487–4696 + banner), legacy v232 building modal (map.html 316–375, map.css 882–1149), `_cf*` orphan renderer (7860–8275), fetchRealBoundary (4199–4255), shield debug box |
| Already ported (reuse) | camera store + `_CAMSYNC` → `CameraStoreService`; proxy discovery → `EngineDiscoveryService`; probe + v1046 rule → `StreamProbeService`; wizard blocks (`add-camera-ported` everywhere); geo assets `/geo/*.json` + `GeoDatasetsService`; Nominatim → `PlaceSearchService` |

## 1. UI concerns → Angular artifacts (sub-run 1)

| # | Legacy concern (source) | Target artifact | Kind | Extends / tier |
|---|---|---|---|---|
| 1 | Route `#map` page root: `#map` container, HUD mounts, drawer host, banner host, popup host | `MapShellComponent` (smart) | component | `BaseMapComponent` → `BaseComponent` (§6.5) |
| 2 | Mapbox boot + style.load re-setup guard + camera sources/layers/overlay + selection/coverage + boundaries + road highlight + 3D-buildings hover (initMap, setupCameraNetwork, setupStems2D, selectCamera, toggleAreaBoundary, clickRoadRow, buildings-3d install/hover) | `MapShellController` (framework-free class, `core/map-shell.controller.ts`) | controller | — (robots-controller precedent, deviation #11; NOT Angular-aware; `init(host, cfg)`/`destroy()`) |
| 3 | Live camera popup above pin: pcl-* card, MJPEG `/start`+`/feed`, YouTube AI path + iframe fallback, no-stream state, status pill, fullscreen, close→stop (dashboard.js `_showCamLivePopup`/`_aiStartYouTube`/`_camLiveStartRtsp`) | popup module inside `MapShellController` (`core/live-popup.ts`) | controller part | uses `StreamProbeService` start/stop + `EngineDiscoveryService` |
| 4 | HUD top cards (Observation / Detection Engine / Alerts), left rail (search, Incidents, Cameras, Employees, Devices), bottom patrol cards (M01/M02), zoom widget, network toggle | `MapHudComponent` (dumb) | component | `BaseComponent`; Detection card → `Client.detectionLog()`, patrol cards → `Client.robots()`, rest decorative as legacy |
| 5 | Engine banner (`_cfVersionCheck` + `#cf-engine-banner`) | `EngineBannerComponent` (dumb) | component | driven by `EngineStatusService` (§2); semantics flagged D6 |
| 6 | Drawer shell: header (title, net-toggle mirror, close), toolbar (group-by btn+menu, collapse-all), count row, resize handle 280–720px (`toggleDrawer`, map.html 119–184) | `CamerasDrawerComponent` (smart) | component | `BaseMapComponent` |
| 7 | Real camera tree: 6-level group-by (sector/district/area/type/building/floor), levelKL skip rule, sort contract (camera rows first → floors/sectors numeric → folders by name), badges = camera counts, chevron folds / row acts (`_ctCams`, `_CT_LEVEL_DEFS`, `_ctLevelNodes`, `_ctRender` wiring) | `CameraTreeComponent` (dumb, recursive via ng-template) | component | inputs: prepared nodes; outputs: toggle/cam/area/sector/grp/bld/road actions |
| 8 | Group-by dropdown (dashboard `cam-group-menu` classes, persisted selection) | `GroupByMenuComponent` (dumb) | component | `BaseComponent` |
| 9 | Search mode: rail toggle lights up, whole drawer becomes search surface, empty-query prompt, Esc/✕/close exits (`enterSearchMode`/`exitSearchMode`/`clearSearch`) | drawer state in `MapDrawerStore` + search bar in `CamerasDrawerComponent` | — | — |
| 10 | Search results grouped by source: Areas (communities) / Buildings (all) / Cameras / Roads / Map results (Nominatim, 350ms + seq guard) with per-row actions (`_ctRenderSearch`, `_ctQueuePlaces`) | `DrawerSearchResultsComponent` (dumb) | component | `PlaceSearchService` reuse |

## 2. State & services

| Legacy state/logic | Target | Tier |
|---|---|---|
| `_getCameraStore` mirror + `_CAMSYNC` + `window._refreshAllCameras` | **reuse `CameraStoreService`** — map layers re-render on its store changes (expose/subscribe to its change signal; the wizard hook `_refreshAllCameras` becomes this subscription) | shared (exists) |
| `_bld3dDiscoverProxy` / localStorage `microspot_rtsp_proxy_url` | **reuse `EngineDiscoveryService`** | shared (exists) |
| popup `/start` + `reused` + `/stop` + `/feed` lifecycle | **reuse/extend `StreamProbeService`** (owns the v1046 reused rule) | shared (exists) |
| `_cfLiveTick` `/status` poll (5s, visibility-gated) + `_cfVersionCheck` | `EngineStatusService` (**shared-module**, new): `interval(5000)` gated by route active + `!document.hidden`; exposes workers-by-url map + engine version + reachability; the drawer/live-dot consumer is dropped (D3) — the banner and future features consume it | shared (new) |
| `DUBAI_COMMUNITIES_GEOJSON` + `SECTOR_INFO` + `AREA_COORDS`/`AREA_FEATURE_BY_ID` + dashboard.js `_camAreaPath` (sector/district mapper) + `_ctAreaName`/`_ctRoadMeta` indexes + boundary features for area/sector/group | `GeoIndexService` (feature `services/`): built on **`GeoDatasetsService`** assets + a NEW `/geo/communities.json` asset (generated one-shot from the legacy literal, byte-same features); sector/group boundary sets re-derived from the dataset (replaces demo-TREE `_areaIds` aggregation — same visible result, D2) | Tier C-ish (root) |
| `_ct` open/closed sets, `noDefaults`, `bigFleet`, search mode/query, group selection (localStorage `microspot_ct_group` v2 shape — SAME key, prefs carry over), Nominatim results state | `MapDrawerStore` (signals, `store/map-drawer.store.ts`) | signal store |
| `window._selectedCamId` + selected-source split + coverage reveal state | internal to `MapShellController`; selection exposed as a store signal for future tree highlight | controller |
| Nominatim places (`_ctQueuePlaces`) | **reuse `PlaceSearchService`** | shared (moved, D5) |

No `TableService` in this feature — nothing here is a paginated server list; the tree is a client-side
grouping over the camera registry + static geo datasets.

## 3. Models & constants

- `TreeCamRecord` — id, type ('in'/'st'), name, areaCode/areaName, rId/roadName/lng/lat (street), gId/bName/bLng/bLat/floor (indoor), prebuilt search haystack `q`.
- `TreeNode` — key, label, icon, count, depth, action descriptor, children (prepared in TS; template renders).
- `GroupLevel` = 'sector'|'district'|'area'|'type'|'building'|'floor' + `GROUP_LEVEL_META` (labels/icons).
- `EngineWorkerModel` — id, url, alive, status, fps; `EngineStatusModel` — version, workersByUrl, reachable.
- `CommunityFeature` (props n/a/c/s), `SECTOR_INFO` (9 sectors), `HW_LABELS`/`HW_LABELS_AR` (order-locked to roads dataset).
- Badge constants: CAM_GLYPH_PATH, colours online `#2563EB` / offline `#F5C518` / selected `#FFD60A`, BADGE_PX 15, BADGE_ALT 15, stem/occlusion constants — ported verbatim into `core/badge-assets.ts`.
- Reuse `CameraModel` (wizard) for registry records.

## 4. Slugs / client / routing (STEP B scope)

- `SLUGS.MAP = 'map'` (already present).
- `map.client.ts` → spread into `Client`: `map()`.
- `pages/routing.ts`: `{ path: SLUGS.MAP, loadChildren: … MapModule }`. Making `/map` the app's default route = separate flagged ask at the gate (D7).
- Environment: `mapbox.accessToken` + `mapbox.styleUrl` added to `environment.ts` → `API_SERVICE_CONFIG.MapBoxToken` (values copied verbatim from `map-main.js:2,46` — never from memory, per CLAUDE.md §3).

## 5. Engine / external contract notes the services MUST encode

1. `GET /status` → `{version, workers:[{id,url,alive,status,fps}]}`. Live rule: `alive && (/live|connected/i.test(status) || fps>0)`. YouTube-URL cameras count online with NO worker. Fetch failure → reset discovery, re-probe next tick.
2. `POST /start {url}` → `{id, reused?}`. **NEVER `POST /stop/<id>` for a `reused` worker** (v1046 — kills the autorun stream for 60s). The LEGACY map popup violates this (dashboard.js 1297–1302 stops unconditionally); the port stops only workers it created (D4 — bug-fix flag).
3. `/feed/<wid>` MJPEG: bind as `<img src>` ONLY (+cache-buster); clear `src` to disconnect (browser ~6-connection cap); MJPEG `onload` unreliable → 2s reveal fallback (legacy behaviour).
4. `/cameras/state` sync — fully encoded in `CameraStoreService` (server-wins pull, debounced push, version echo guard). The map NEVER writes the store in sub-run 1 (read-only consumer).
5. Nominatim: `jsonv2`, viewbox `54.8,25.4,55.6,24.7` bounded, limit 6, `accept-language: en,ar`, 350ms debounce + sequence guard (all already in `PlaceSearchService`).
6. Mapbox: **3.8.0 exact pin** (status doc deviation #12 — do not bump). Style `mapbox://styles/amjooood/cmp41srn9000901shajpx3sph`. `style.load` wipes layers/sources but NOT the stems canvas — re-add guard ported verbatim (double-setup trap, memory lesson). Occlusion probe diff only on styles with 3D objects (`lightPreset` — false for the current custom style; logic ported for parity).
7. Cluster contract: clusterRadius 55, clusterMaxZoom 16, `clusterProperties {offline: sum}`; pins render past zoom ~15.5; selected camera lives in its own unclustered source (visible at any zoom).
8. Geo assets are LAZY (roads ~83MB) — the drawer loads `buildings-by-area` + `communities` + `area-names` on open; `roads-geom` only on first road action (GeoDatasetsService pattern).

## 6. Flagged decisions (for the gate)

| # | Decision | Status |
|---|---|---|
| D1 | Sub-run 1 ships in TWO verified checkpoints: **1a MapShell** (map + badges + selection/coverage + live popup + HUD/zoom + banner) then **1b drawer** (tree/search/group-by/boundaries/road-select). One decomposition, one approval, a short Arabic report after each checkpoint | proposed |
| D2 | Demo scaffolding is NOT ported: demo TREE + synthetic camera generator (TARGET_CAMERAS=0 → zero features today), grid view, spots filter panel, height-scan tool, legacy v232 building modal, `_cf*` orphan renderer. Sector/group boundary drawing re-derived from the communities dataset (same visible behaviour). The map's camera source = REAL road cameras from the registry only + per-building badges | proposed — needs explicit yes |
| D3 | Live dots in the drawer: the CURRENT real tree has none (the dot-patcher targets the retired `_cf` DOM). Port without dots; `EngineStatusService` makes adding them later trivial | proposed (as-is) |
| D4 | Popup close sends `/stop` ONLY for non-`reused` workers — fixes the legacy v1046 violation on the map popup | proposed (bug-fix) |
| D5 | `GeoDatasetsService` + `PlaceSearchService` move from `camera-wizard/services/` to `shared-module/services/` (now consumed by 2 features); imports updated, behaviour identical | proposed |
| D6 | Engine banner: legacy compares engine build vs the `?v=` cache-buster — meaningless in the Angular build. Port as **reachability banner** ("engine offline / restart needed" when `/status` unreachable), version-mismatch text retired | proposed |
| D7 | Building-badge / 3D-building / tree-building clicks in sub-run 1: fly + honest "building view arrives with the next stage" toast (camera-wizard stage-boundary precedent). Building panel + stage = sub-run 2 | proposed |
| D8 | Shell postMessage progress bridge (`mspot:map-progress/ready`) targets the LEGACY boot loader — not ported (Angular shell has no map loader); map readiness stays internal | proposed |

## 7. CSS / i18n

- Port from `styles/map.css` into the screen stylesheet (`ViewEncapsulation.None` on the smart root, id selectors → classes, legacy class names kept): 1–8 (vars/reset), 10–28 (cam popup), 30–54 (token/gradients/topbar), 56–226 (hud), 228–313 (drawer core), 379–573 (selection/search/count), 575–607 (zoom), 610–672 (patrol variants), 1361–1369 (banner), 1397–1428 (bld-cluster badge), 1809–1837 (ct-* rows + search-mode). From `dashboard.css`: the pcl-* live-card block + `cam-group-menu` block (scoped under the map screen, recordings-CSS precedent). NOT ported: filter panel, grid, legacy bld modal, hsb, cf orphan, dl (already ported), bldp/stage/fv (sub-run 2), dm (sub-run 4).
- `display: contents` on section hosts (flex-chain rule); drawer width via `--drawer-width` custom property (resize handle writes it).
- Icons: Tabler webfont; badge/tree SVGs inline (ported verbatim helpers).
- i18n vocab (en + real ar), ~35 keys: drawer title/toolbar tooltips, group-by labels, search placeholder/prompt/empty, count labels, popup states (Connecting/Live/No signal/No stream configured), banner, HUD titles, patrol labels, next-stage toast.
