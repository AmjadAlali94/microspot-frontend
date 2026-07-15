# STEP A — Decomposition: dashboard.js `rec-*` block → feature `recordings`

> §16 gate artifact. Source: 4-reader inventory + completeness critic over the
> recordings block in `scripts/dashboard.js` (~2323–2520 + player ~3130–3360),
> `.rec-*` CSS in `styles/dashboard.css`, and the engine handlers in
> `tools/rtsp-proxy/rtsp_proxy.py` / `entity_registry.py`. 2026-07-10.
> Companion: the detection-log feature is the structural template; only
> recordings-specific facts are spelled out here.

## 1. UI concerns → Angular artifacts

| # | Legacy concern | Target artifact | Extends |
|---|---|---|---|
| 1 | Pane lifecycle, 15s auto-refresh (self-stopping on route exit), sidebar badge count | `RecordingsComponent` (smart) | `BaseTableRecordingsComponent` (§6.5) |
| 2 | Toolbar: camera `<select>` (client-side filter, no refetch), Refresh, Clean thumbnails, Delete all (danger) — both destructive actions behind `confirm()` | `RecordingsToolbarComponent` (dumb) | `BaseComponent` |
| 3 | Stats cards ×4: Free disk (amber when `disk.free < 20 GB` — frontend rule, threshold 21474836480 bytes), Clips `N · size`, Thumbnails `N · size`, Databases (registry+faces bytes summed) | `StorageStatsComponent` (dumb) | `BaseComponent` |
| 4 | Result bar: `N clips · total size` + hidden bulk button `Delete selected (N)` | folded into results component | — |
| 5 | Table: select-all header checkbox, per-row checkbox (Set of rec_ids survives repaint, reset on pane entry), thumb cell (lazy `<img>` `/recordings/thumb/<id>` + `ti-video` placeholder + onerror removal; missing file → `ti-video-off`), camera_id, start (`Mon D, HH:MM:SS`), duration (`Ns`/`Nm Ns`, **`recording…` when `end_at` NULL** — live open segment), size or `file missing` (row gets `.rec-missing`), Play (only when `exists`) / Delete | `RecordingsTableComponent` (dumb) + `RecordingRowComponent` optional — keep one component, rows via `*ngFor` (simpler than detection-card split; rows are `<tr>`, not cards) | `BaseComponent` |
| 6 | Empty state: "No recordings yet — turn on Recording globally in the controller, or per camera in its AI settings" | in table component | — |
| 7 | Error states: `legacy` (404 on list/stats → "Engine needs a restart" + restart row) / `offline` (unreachable → plug icon row) | in table component (same errKind pattern as detection-log) | — |
| 8 | Player modal: title `camera · start-time`, video with **known rec_id** (no `/recordings/at` lookup), offset optional, spotlight veil for ALL persons (no gid → plural `tracks`) | **shared `PlaybackPlayerComponent`** — extend `PlaybackSpec` with `direct?: { recId: number; offset?: number; gid?: string | null }` branch that skips the lookup | existing shared |

## 2. State & services

| Legacy | Target | Notes |
|---|---|---|
| `_dashRec.items/stats/cam/sel/timer/loading/err` | `RecordingsService extends TableService<RecordingModel>` (Tier C, root) | `find()` GET override → `/recordings/list`; **the endpoint returns ALL rows, no paging** — keep full list in state (legacy parity), camera filter applied in a component-level getter (client-side, like legacy). switchMap single-flight pipeline copied from detection-log (fixes the legacy `s.loading` click-swallow race — D1). |
| stats fetch | `fetchStats()` on same service → `/storage/stats` → `StorageStatsModel` | fetched in parallel with the list each refresh; **legacy keeps last-good stats during offline** (cards never cleared on error) — ported as-is (D3). |
| 15s auto-refresh | `interval(15000)` in service, `startAuto()/stopAuto()`, gated on route active | self-stopping via component `ngOnDestroy` (legacy checked hash+DOM). |
| selection Set | `sel: Set<number>` on the service state; reset on route entry; survives repaint | select-all = all VISIBLE (filtered) rows. |
| `recDelete/recDeleteSel/recClearAll` | `deleteRecordings(ids: number[])` → POST `/recordings/delete` `{ids}`; `clearAll()` → POST `/recordings/clear` | confirm dialogs stay native `confirm()` (parity — D4); after mutation: refetch. |
| `recCleanThumbs` | `cleanThumbs()` → POST `/storage/thumbs/clean` → alert freed bytes | orphaned-thumb sweep (registry-referenced files are kept). |
| sidebar badge `_dashRecCount` | count exposed on service (`items.length`) — nav badge wiring deferred to the layout/nav feature | note in doc. |
| formatters `_recBytes/_recWhen/_recDur` | pure methods on the table component (same rules incl. 1s floor, GB/MB/KB steps) | `recording…` for NULL `end_at`. |

## 3. Engine contract (verified against the Flask/registry source)

1. `GET /recordings/list` → `{ok, items:[{rec_id, camera_id, start_at, end_at, size, exists, fps}]}` — epoch SECONDS; `end_at` **NULL = live open segment** (still recording, v1111 live-edge indexing); `exists` = file on disk; no pagination; newest first.
2. `POST /recordings/delete` `{ids:[…]}` → `{ok, deleted, freed}` (bytes) — deletes clips + sidecars + thumbs + rows.
3. `POST /recordings/clear` → wipes indexed recordings (files first, then rows).
4. `GET /storage/stats` → `{ok, disk:{free,total}, recordings:{count,bytes}, thumbs:{count,bytes}, db:{registry,faces}}` — bytes everywhere; the 20 GB amber threshold is a FRONTEND rule.
5. `POST /storage/thumbs/clean` → `{ok, removed, freed}` — orphaned thumbnails only.
6. `GET /recordings/thumb/<id>` → jpeg or 404 EMPTY body (img onerror, never parse).
7. `GET /recordings/file/<id>` → mp4 with Range (native `<video>` seeking); 404 empty on missing/traversal-guard.
8. `GET /recordings/track/<id>` (spotlight) — registry off → HTTP 503 `{ok:false}` (NO error key); handled by the shared `PlaybackHttpService` already.
9. Legacy-engine detection: list/stats **404** → "restart needed" state (the endpoints predate v1040).
10. **Retention purge:** the engine deletes clips older than ~2 days automatically (`purge_old_recordings(2.0)`, throttled 300s) — the list shrinks with no user action; the 15s auto-refresh absorbs this (no special UI).
11. Recorder lifecycle shaping the list: open/close/zero-frame-drop/boot-sweep — NULL-end rows are normal at the live edge, crash orphans are capped at boot.

## 4. Slugs / client / routing (STEP B)

- `SLUGS.RECORDINGS` exists; `recordings.client.ts` → `recordings: () => formUrl(SLUGS.RECORDINGS)`; spread into `Client`; lazy route in `pages/routing.ts`.

## 5. Flagged decisions (approve at the gate)

| # | Decision | Note |
|---|---|---|
| D1 | switchMap single-flight replaces the legacy `s.loading` guard, which **silently swallowed** overlapping refresh clicks (same race detection-log had pre-v1039, never fixed here) | behaviour improvement, same class as the approved detection-log D2 |
| D2 | Player gets a `direct` mode (known rec_id, skip `/recordings/at`) in the SHARED `PlaybackSpec` — additive, detection-log unaffected | the dashboard `_recSpot` duplicate retires when this feature ships |
| D3 | Stats cards keep last-good numbers during offline/legacy errors (legacy behaviour) — ported as-is | table shows the error row meanwhile; honest enough |
| D4 | Destructive confirms stay native `confirm()` (parity); the team can swap to a modal later | Delete selected / Delete all / Clean thumbnails |
| D5 | Sidebar badge count deferred — no nav shell exists yet in Angular; the count is exposed on the service for the future layout | — |

## 6. CSS / notes

- Port `.rec-*` rules from `styles/dashboard.css` (stats cards, table bits, `.rec-danger`, `.rec-gone`, `.rec-missing`, `.rec-spot-wrap/.rec-spot-btn` already partly in the shared player) + borrowed classes used by the rows: `.ppl-cell-id`, `.ppl-dim`, `.ppl-num`, `.ppl-empty`, `.cam-row-actions`, `.dash-btn*` — COPY into the feature stylesheet (they stay in dashboard.css for the legacy screens).
- Screen-global stylesheet on the smart root, `ViewEncapsulation.None`, `display: contents` host rule for section components (detection-log recipe).
- The legacy pane had a map split-column (`mountDashMap`) — NOT ported: the Angular screen is the table+stats page; the map belongs to the map feature (flagged as scope decision, matches ANGULAR-HANDOFF surface split).
- Dead legacy artifacts NOT ported: `data-rec` row attribute (never read), `_dashRec.proxy` dead write.
