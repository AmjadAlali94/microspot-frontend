# STEP A — Decomposition: add-camera flow → feature `camera-wizard`

> §16 gate artifact. Source: 3-reader inventory + completeness critic (13 findings folded
> in) over `scripts/add-camera.js` (1,241 lines), the shared camera drawer inside
> `scripts/dash-building3d.js` (blocks 145–616, 8043–8540, 12723–13488), wizard markup in
> `pages/map.html` (1415–1544 + drawer 1229–1352), CSS in `styles/dashboard.css`, and the
> engine handlers in `tools/rtsp-proxy/rtsp_proxy.py` (read-only). 2026-07-11.

## 0. Shape

ONE lazy feature `camera-wizard`, route `SLUGS.CAMERA_WIZARD` (`/add-camera`). Two modes
inside it — **Indoor** (pick a building) and **Roads** (drop a camera on a road corridor)
— then both hand off to the SAME 3-step **camera drawer** (Direction · Setup · AI).
The drawer is also the **edit surface**: the cameras table's settings button and road-camera
edit reuse it (entry points differ only in seeding + save adapter). Legacy's fourth entry
point (plan-editor placement) stays with the future map feature.

**Two shared services born here** (in `shared-module`, consumed later by the map feature):
- `CameraStoreService` — the uid-keyed camera store + plans document, `GET/POST /cameras/state`,
  server-wins boot pull, 800 ms debounced push with version echo guard (legacy `_CAMSYNC`, v1011).
- `StreamProbeService` — one probe engine for BOTH the step-2 "Test connection" and the
  save gate (legacy had two copies): `POST /start` → poll `GET /status` every 700 ms ≤ 6.5 s →
  success = `live|connected|fps>0` → `POST /stop/<wid>` **ONLY when `reused === false`**
  (killing a reused worker triggers the auto-runner's 60 s backoff — v1046 rule);
  YouTube URL = instant online (iframe preview, no proxy); no proxy = 'skip' (save proceeds).

## 1. UI concerns → artifacts

| Legacy concern | Target | Kind |
|---|---|---|
| Route lifecycle, step pages (mode pick → location pick), body-class equivalents (`addcam-active`/`addcam-roads` → host classes), **ONE centralized teardown** (route leave + cancel + save all clear: marker, cone, corridors, pending building, drawer state) | `CameraWizardComponent` (smart root, `ViewEncapsulation.None` screen stylesheet) | component |
| Mode tiles (Indoor active; Outdoor/Street-disabled tiles alert "coming soon" — parity) | `ModePickComponent` (dumb) | component |
| Location-pick map: **own Mapbox instance** (D1), fitBounds anti-lost (zoom < 9.5 → fit all buildings, left padding 430 when drawer visible), building pick by nearest-centroid (parity), guide banner (bottom for indoor / top for roads), confirm card "Use this building", road corridors + click hit-test + pink flash hint + draggable glass-badge marker + live coverage cone | `LocationPickComponent` (owns the Map) + `PickMapController` (framework-free class — robots pattern; corridors/marker/cone are imperative Mapbox work) | component + class |
| Buildings drawer: search-filtered list (name/gId, named-first sort, cap 400 + "+N more"), places+roads section via Nominatim | `BuildingListComponent` (dumb) | component |
| Nominatim search (BOTH boxes): 350 ms debounce + **sequence guard** for both (D5), Dubai viewbox `54.8,25.4,55.6,24.7` bounded, jsonv2, limit 5/7, accept-language en,ar | `PlaceSearchService` (feature-scoped) | service |
| The 3-step camera drawer: stepper dots + Back/Next/Save-on-last, step 1 Direction (tilt/fov/fovV/rotation sliders + PTZ canvas redraw; **range stays a seeded constant — no control**, parity D8), step 2 Setup (name, quick-paste RTSP decompose, ip/port/user/pass/path composer, codec chips, Test connection + MJPEG/YouTube preview, status badge), step 3 AI (accordions People/Vehicles/Recording; toggles/sliders/chips from the tables below; child rows dim+lock when parent off; **all keys always collected** — dimming is visual only) | `CameraDrawerComponent` (reactive form) | component |
| Road-mode synthetic "Location ✓" step prepended to the stepper (parity) | in drawer component (mode flag) | — |
| Save gate: probe → success toast "camera connected" / failure → confirm dialog "save anyway?" (native confirm, parity D3-family); double-submit latch; **Enter in the name field commits from ANY step** (parity); NO Escape-close (parity) | drawer + `StreamProbeService` | — |
| Save adapters: new road camera → store record `kind:'road'` (uid `mscam-*`); road edit → update same record preserving id/uid; indoor settings edit → write back into the plan element **resolved BY UID** (D4 fix), fallback positional; after save: sync push + refresh hooks; save failure → alert + STOP (never silently continue) | `CameraStoreService` methods | service |
| Datasets: buildings (5.2 MB) + roads geometry/meta/by-area (78 MB) | `GeoDatasetsService` — lazy `fetch()` of static assets on first use, cached for app lifetime; roads fetched only when road mode enters (D3) | service |

## 2. State & wiring

- Wizard state (`state.env/gId/lng/lat/roadId/roadName/areaCode`) → component state; the
  vestigial fields (`px/py/placed`, `_canvas/_ctx`, `_marker`) are NOT ported.
- Corridor zone cache: accumulate-only per session (v743 anti-flicker — nothing removed
  until wizard exit), declutter by zoom (all roads ≥ 15.5, hwIdx ≤ 9 ≥ 14.5, majors below),
  build skipped under zoom 13, viewport +15% padding, buffer = width/2 + 2 m (turf).
- Road width: `_ROADS_META.width_m` if > 0 else `HW_DEFAULT_WIDTH[hwIdx]`
  (`[24,12,20,10,16,8,13,7,10,6,7,6,6,5]` m, index 13 fallback).
- Floor count resolution (indoor commit): localStorage `microspot_bld_floors` override ≥ 1
  wins; else height (possibly `microspot_building_edits_v1.modified[gId].maxH`);
  else `max(1, round(h/3.5))`, default h 30. Commit goes straight to floor 1 (step-2 floor
  pick is BYPASSED legacy — not ported, D7).
- AI tables (the wire contract — key names are the engine's):
  - sliders: `face_thresh` 0.45 · `face_hz` 8 · `face_det` 1920 · `person_conf` 0.35 ·
    `conf` 0.25 (clothing) · `vehicle_conf` 0.45 · `vehicle_min_area` 0.005
  - toggles: `people, person_colors, face, vehicles, vehicle_colors, lpr, recording,
    body_reid, col_pose, col_sam, vehicle_fine` (default-ON set: people, person_colors,
    vehicle_colors — records missing the key are treated ON)
  - chips: `vehicle_classes` ⊆ [Car, Motorcycle, Bus, Truck] (empty = all)
  - **New camera seeds fixed Microspot defaults (v1043) — NEVER `/config`.** (The stale
    in-source comment at dash-building3d.js 8273 says otherwise — code wins.)

## 3. Engine contract (verified against rtsp_proxy.py — read-only)

1. `GET /cameras/state` → `{ok, exists, version, cameras, plans}` (no doc: exists false,
   version 0, empty objects). `POST` body MUST be `{cameras:object, plans:object}` else 400;
   server stores verbatim, bumps version (server-authoritative), atomic write; side effects:
   running workers' ai refreshed live + auto-runner woken.
2. `POST /start {url}` → `{id, feed, reused}`; reuse = exact URL or same YouTube video id
   (any URL form). `GET /status` → `{version, workers:[{id,url,alive,status,fps,error}]}`.
3. `POST /stop/<wid>` — NEVER for `reused:true` workers.
4. Engine reads from a camera record ONLY: `rtsp` (matching), `uid`/`id` (stable identity →
   recordings/appearances keys), `ai` dict (keys above). Registered camera: own ai → Microspot
   defaults; NEVER controller globals. `ai:{}` = registered-unconfigured.
5. External: Nominatim (`nominatim.openstreetmap.org/search`, jsonv2, Dubai viewbox).

## 4. Flagged decisions (approve at the gate)

| # | Decision |
|---|---|
| D1 | The pick map is an **own Mapbox instance** (3.8.0 pinned) — legacy re-parented the app's shared map DOM, but no app map exists in Angular until stage 7. Corridors/marker/cone layers live on this instance (legacy's cone lived in map-main.js). When the map feature lands it MAY absorb this — boundary documented. |
| D2 | **One centralized teardown** replaces legacy's fragmented cleanup — fixes real legacy leaks (critic-confirmed): abandoning the road flow left the re-parented drawer orphaned over the next page, the marker + cone on the map, and a stale confirm card that could commit the OLD building on re-entry. |
| D3 | Datasets become lazily-fetched cached assets (`public/geo/`) instead of boot `document.write` — roads (78 MB) load only when road mode opens. Same shapes kept verbatim. |
| D4 | Edits resolve the target camera **by uid** (positional index only as fallback) — the legacy positional guard can silently write onto the WRONG camera after a concurrent plan change / server re-pull. |
| D5 | One search service with the sequence guard for both boxes — the legacy road-mode search lacked the guard (stale responses could overwrite newer results). Same class as approved D-fixes in prior features. |
| D6 | Probe + Test-connection fold into one `StreamProbeService` (two legacy copies, same endpoints/rules). |
| D7 | Dead legacy code NOT ported: standalone step-3 Three.js viewer (935–1214, never invoked), floor-pick step 2 (bypassed since v627), fallback road-options panel, `_roadFirstPoint`, dead `MAPBOX_TOKEN/_marker/_canvas/_ctx`, retired `det-blk`/loctype wiring, dead globals `_bld3dGoStep`/`_closeRoadCamWizardUI`, dead CSS descendant selector (`#dashboard-view #addcam-view`). |
| D8 | Parity quirks preserved deliberately: Enter-to-save from any step; no Escape-close; nearest-centroid building pick (not polygon hit-test); `range` non-editable (seeded 12 / prior value); AI dict always carries all keys; native confirm/alert dialogs; "coming soon" tiles; desktop-only layout (legacy has zero media queries). |
| D9 | Toast layering fixed: the "camera connected" toast renders ABOVE the drawer (legacy z 99999 vs drawer z 100000 — occluded). |
| D10 | `CameraStoreService` + `StreamProbeService` live in `shared-module` as map-feature-bound infrastructure; the wizard consumes, does not own. Undo (`_pushUndo`) stays with the plan editor (map feature) — wizard saves are not undoable (legacy parity). |

## 5. CSS

Port from `styles/dashboard.css` (NOT map.css): addcam screen 3308–3491 (+ confirm card,
place chips, loading overlay), roads tweaks + guide 5803–5860, mapsearch 5871–5920, drawer
shell 2972–3130, chips 3725–3756, switches 3824–3894, ai-slider 3897–3920, stepper
4170–4241, accordions 4245–4285, connect badge ~4400–4430, tog-desc/ai-sub/is-off
6144–6152 — scoped under `.acam-screen` (recordings/people recipe); borrowed generics
(`.dash-btn`, `.dash-title-sub`) copied in scoped form. The screen is a ROOT-level overlay
(legacy sat outside `#dashboard-view` — v1029), z-layering: screen < drawer < toast (D9).
