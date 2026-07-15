# STEP A — Decomposition: `scripts/detections.js` → feature `detection-log`

> §16 gate artifact. Source: exhaustive 5-reader inventory + adversarial completeness
> critic over `scripts/detections.js` (~660 lines), `styles/map.css` dl-* blocks,
> `pages/map.html` integration points, and the engine endpoints in
> `tools/rtsp-proxy/rtsp_proxy.py` / `entity_registry.py`. 2026-07-09.

## 1. UI concerns → Angular artifacts

| # | Legacy concern (source) | Target artifact | Kind | Extends / tier |
|---|---|---|---|---|
| 1 | Route `#detections`, `#detlog-view` lifecycle, 4s live poll wiring, `body.detlog-active` | `DetectionLogComponent` (smart) | component | `BaseDetectionLogComponent` → `BaseTableComponent` (§6.5 feature-base pattern) |
| 2 | Topbar: back, title, Live toggle, Time/Cameras/Tune pills + search row (`build()` topbar, `runSearch`, `syncLiveBtn`) | `DetectionFilterBarComponent` (dumb) | component | `BaseComponent` |
| 3 | Entity tabs All/People/Vehicles + "Soon" (Objects/Animals) (`S.tab`, `[data-dl-tab]`) | `EntityTabsComponent` (dumb) | component | `BaseComponent` |
| 4 | Attribute panel: people upper/lower colour cards + coming-soon cards; vehicle type cards + colour + plate hint (`renderAttrPanel`, `card()`, `DL_VTYPES`) | `AttributePanelComponent` (dumb) | component | `BaseComponent` |
| 5 | Active filter pills + per-pill remove + clear-all (`renderActive`, `[data-dl-rm]`, `[data-dl-clear-filters]`) | `ActiveFiltersComponent` (dumb) | component | `BaseComponent` |
| 6 | Results head (count/updating) + card grid + Load more + empty/legacy/offline states (`renderResults`) | `DetectionResultsComponent` (dumb) | component | `BaseComponent` |
| 7 | Single result card: thumb (`has_thumb` + onerror), LIVE tag, chips (visits/duration/face%/type), colour dots, since-hint (`renderResults` card html) | `DetectionCardComponent` (dumb) | component | `BaseComponent` |
| 8 | Time popup: ranged chips + custom datetime-local pair (`openPopup('time')`, `rangeBounds`) | `TimeRangePopupComponent` (dumb) | component | `BaseComponent` |
| 9 | Cameras popup: chips from `/detections/cameras`, live dot (`openPopup('cams')`) | `CameraPickerPopupComponent` (dumb) | component | `BaseComponent` |
| 10 | Colours popup: 12-swatch grid + None (`openPopup('colors')`, `DL_COLORS`) | `ColorPickerPopupComponent` (dumb) | component | `BaseComponent` |
| 11 | Tune popup: 4 sliders + live labels + Apply-to-all + result line (`openPopup('tune')`, `tuneSliderHtml`, `DL_TUNE_FMT`) | `TunePopupComponent` (dumb) | component | `BaseComponent` |
| 12 | Player modal: live MJPEG branch (`live_wid` → `/feed/<wid>` as `<img>`), recording branch (`/recordings/at` → `<video>` + offset seek), no-recording message, teardown killing streams (`openPlayer`, `closePlayer`) | `PlaybackPlayerComponent` (dumb, **shared-module**) | component | `BaseComponent` — reused by `recordings` + `people` features |
| 13 | Spotlight curtain `_dlSpot*`: sidecar track load, binary-search + interpolation (`spotFind` port), 50% veil + gold cut-out, letterbox mapping, rAF lifecycle, ON/OFF button | `SpotlightCanvasDirective` (**shared-module**) | directive | — (verbatim math port; retires `dashboard.js` `_recSpot` duplicate when recordings migrates) |

## 2. State & services

| Legacy state/logic | Target | Tier |
|---|---|---|
| `S.items/total/offset/loading/queued` + `refresh()/buildParams()/rangeBounds()` | `DetectionLogService extends TableService<DetectionModel>` — `fetch()` override → `GET /detections/log`; paginator = limit 60 offset-based; `switchMap` replaces the `S.queued` bitmask race guard | **Tier C** (root-provided) |
| `S.tab/q/upper/lower/vcolors/vtypes/cams/range/from/to` | filter slice of the same service state (`patchState`) | Tier C |
| `S.camList` + `loadCameras()` | `fetchCameras()` on the same service → `DetectionCameraModel[]` | Tier C |
| `S.liveMode/S.timer` + `startLive()/stopLive()` | RxJS `interval(4000)` in the service, gated by: route active + liveMode + `offset===0` + `!document.hidden` + player closed; `takeUntil` destroy | Tier C |
| `S.tune` + `seedTuneFromServer()/tuneApply()` | `TuneService` — seed from `GET /cameras/state` first camera `ai` (per-key fallback to defaults); `POST /cameras/ai/broadcast`; re-read `applied{}` from response; camera-store resync hook (no-op stub until `map` feature exists — legacy calls `window._camSyncPull`) | Tier C (feature core) |
| `proxy()` + `window._bld3dDiscoverProxy` + localStorage `microspot_rtsp_proxy_url` | `EngineDiscoveryService` (**shared-module**) — `config.apiUrl` default, localStorage override, probe fallback; replaces 3 duplicated copies (detections/dashboard/map-main); reset-on-failure retained | shared util (root) |
| `/recordings/at`, `/recordings/file`, `/recordings/track`, `/feed` URL logic | `PlaybackHttpService` (**shared-module**) — `recordingAt(cam,t)` branches on `body.ok` NOT HTTP status; `trackFor(recId, gid?)` handles BOTH shapes (`track` singular with gid / `tracks` plural without); `fileUrl(recId)` native `<video>` + Range; `feedUrl(wid)` + cache-buster, `<img>`-only binding | shared (root) |

## 3. Models & constants (`core/models/`, `core/config/`)

- `DetectionModel extends BaseModel` — appearance_id, global_id, camera_id, entered_at, exited_at, identity_name, identity_status, upper_color, lower_color, vehicle_type, vehicle_color, plate_number, face_score, visit_count, cam_count, first_seen, last_seen, active, has_thumb. **Rules:** all timestamps epoch SECONDS (×1000 for `Date`); `visit_count` floors to 1 when `global_id` is null; entity fields nullable (orphan LEFT JOIN rows).
- `DetectionCameraModel` — camera_id, label, live_wid (null = offline), n, last.
- `TuneSettingsModel` + `TUNE_DEFAULTS` (person_conf .35, face_thresh .45, face_hz 8, face_det 1920) + per-key display formatters.
- `SpotlightTrackModel` — `{w, h, track?|tracks?}` (shared-module).
- `ENGINE_COLORS` (shared-module constant) — the engine's exact 12-colour vocabulary (`COLOR_TABLE` mirror); backend LIKE-matching semantics depend on these strings. Case rule: filter matching is SQL case-insensitive; dot rendering matches case-insensitively on cards.
- `VEHICLE_TYPES` — 4 [label, icon] pairs (feature-local).

## 4. Slugs / client / routing (STEP B scope)

- `SLUGS.DETECTION_LOG = 'detection-log'` (already present).
- `detection-log.client.ts` → spread into `Client`: LIST, CAMERAS, THUMB(id), RECORDING_AT, RECORDING_FILE(id), RECORDING_TRACK(id), FEED(wid), AI_BROADCAST, CAMERAS_STATE.
- `pages/routing.ts`: `{ path: SLUGS.DETECTION_LOG, loadChildren: … DetectionLogModule }`.
- Legacy opener (home HUD card inline onclick → `#detections`) — Angular skeleton links from dashboard placeholder; final nav home lands with the `map` feature.

## 5. Engine contract notes the services MUST encode

1. `GET /detections/log` → `{total, items}`; limit clamped ≤200 server-side; `hasMore = offset+items.length < total`; filters comma-joined; ordering `entered_at DESC`.
2. Old-engine tolerance: `!ok || !json || !('items' in json)` → "engine restart needed" state; unreachable → offline state; **feature-detect fields** (`live_wid`, `visit_count` may be absent).
3. Soft-miss shape: `/recordings/at` + `/recordings/track` return HTTP 200 `{ok:false}` — branch on body.
4. Thumb 404s have EMPTY body — `<img onerror>` fallback, never JSON-parse.
5. MJPEG `/feed/<wid>` is infinite multipart — bind as `<img src>` only; clear `src` to disconnect (browser ~6-connection cap).
6. Recording clips: H.264 mp4, `send_file(conditional=True)` → native Range seeking; seek via `video.currentTime = offset` (video-relative seconds).
7. Track boxes are in clip pixel space (`w,h`) — scale with object-fit letterbox math (ported verbatim).
8. Broadcast whitelist: 6 numeric keys; invalid values silently dropped — trust `applied{}` from the response, not the request.
9. Open segments (`end_at NULL`) cover the live edge + 5s start tolerance — a seconds-old detection already resolves to its clip (v1111).

## 6. Flagged decisions (approved at the gate)

| # | Decision | Status |
|---|---|---|
| D1 | Engine base URL via `API_SERVICE_CONFIG.apiUrl` + localStorage override + probe fallback in ONE `EngineDiscoveryService` (replaces 3 legacy copies) | proposed |
| D2 | `switchMap` replaces `S.queued` bitmask (same visible behaviour, idiomatic) | proposed |
| D3 | Fix legacy bug: custom-range inputs now pre-fill from state (were always empty on reopen; empty Apply silently cleared bounds) | proposed |
| D4 | Fix legacy bug: re-enabling Live triggers an immediate refresh (was up-to-4s lag) | proposed |
| D5 | `body.detlog-active` side-channel (hides engine banner) → explicit route-state; no-op until `map` feature migrates the banner | proposed |
| D6 | Error taxonomy refinement: engine reachable but HTTP 5xx currently shows "restart needed" — port as-is (bug-compatible) and revisit with the team | proposed (port as-is) |
| D7 | Player + spotlight live in shared-module from day one (recordings/people reuse; `dashboard.js` `_recSpot` duplicate retires later) | proposed |

## 7. CSS / i18n

- Port `styles/map.css` dl-* blocks (1242–1395, 1839–1845) into component SCSS files. Also copy the four borrowed dashboard.css rules (`.dash-back`, `.ppl-detail-close` + inline position override, `.cam-live-spin`, `.rec-spot-wrap`) and the `cfPulse` keyframes into the owning components. Known cruft: `.dl-card-meta` declared twice (later flex version wins); `.dl-title-wrap` unstyled.
- Icons: Tabler webfont (incl. `ti-shirt`, `ti-arrow-bar-down`, `ti-palette`); font Poppins — app-level assets in the Angular build.
- i18n vocab (en+ar) — ~40 keys: tabs, pills, attr cards, empty/error states, tune labels, player labels (§14; real Arabic strings, not placeholders).
