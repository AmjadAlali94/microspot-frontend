# STEP A — Decomposition: `robots-missions-page/robots-missions.html` → feature `robots`

> §16 gate artifact. Source: 2-reader inventory + critic over the single 2,315-line file
> (~1,244 CSS · ~110 markup · ~35 rAF shim · ~910 module JS) + `robots-assets/` +
> `vendor/`. 2026-07-10. No engine — fully self-contained demo (the literal "messy
> single file" the blueprint's §16 assumes).

## 0. Shape

ONE lazy feature `robots`, route `SLUGS.ROBOTS`. The Mapbox/Three/SIM machinery stays
**imperative** in framework-free classes under `core/` (playbook rule: never make
Mapbox/Three reactive); Angular components own DOM regions and lifecycles only.

## 1. Artifacts

| Legacy concern | Target | Kind |
|---|---|---|
| Page boot, main Mapbox map + route layers + markers + callout, Three M02 layer, SIM tick loop, follow-camera, ready-class choreography (`.model-ready`/`.mapbox-ready` on `.frame`) | `RobotsComponent` (smart root, `ViewEncapsulation.None`, full ported stylesheet) | component |
| 8 floating robot cards (name chip + per-state body + caret + selection), fleet count | `RobotCardsComponent` (dumb; input fleet+selection, output select) | component |
| Glass drawer (3 zones): per-state title/body/action, mission stats grid, alarm rows, camera viewer (5 static panes + tabs + timestamps, dark for keyoff/maintenance), inert action button (parity: NO listener) | `RobotDrawerComponent` (dumb) | component |
| "Active Mission" nav mini-map (chase camera on the same SIM) + idle overlay + progress bar | `NavPreviewComponent` (owns its Map instance + watchdog) | component |
| History/details page: 6-hour scrubber, state bars + event dots, story replay driving map trail + planned-vs-actual route + robot position + camera recordings + status/battery + clickable event log | `RobotHistoryComponent` (full-screen overlay, own Map + watchdog) | component |
| `SIM` (route arc-length, posAt/snap single-clock, laps, battery, auto-restart) | `MissionSim` class in `core/mission-sim.ts` — pure TS, zero deps | class |
| Three custom layer: Draco GLTF M02, **CPU matrix composition** `M · T(merc) · S · Rx(90°) · Ry(bearing−180)` (pure rotation, NO y-flip; nose = −Z; constant-px scaling) | `M02ModelLayer` class in `core/m02-model-layer.ts` (verbatim math) | class |
| worker-rAF shim (hidden-tab keepalive) | `core/raf-shim.ts` — `installRafShim()/uninstallRafShim()` — **installed on route enter, RESTORED on destroy** (the legacy page was standalone; an SPA must not keep the global patch) | util |
| `guardMapBoot` dead-map watchdog + memoized `getStyleJSON` fetch | `core/map-boot.ts` (shared by the 3 maps) | util |
| `MISSION_ROUTE` (~90 baked City Walk coords) | `core/mission-route.ts` (`export const`) | asset→TS |
| Fleet data + `STATE_META` (8 units, state → label/icon/colour) | `core/models/robot.model.ts` | model |

## 2. Dependencies & assets

- **npm additions** (frontend/package.json): `mapbox-gl@^3`, `three@0.160`, `@types/three`. GLTFLoader + DRACOLoader from `three/examples/jsm` (npm package ships them). mapbox-gl CSS added to the app styles.
- **Static assets** → `frontend/apps/microspot/public/robots-assets/` (m02 gltf+bin, robot-transparent.png, avatar, live.jpg, map-bg, indoor-map) + `public/vendor/draco/` (decoder wasm/js). DRACOLoader decoder path points there.
- Token/style: Mapbox token from `environment.mapbox.accessToken` (same value); style stays stock `dark-v11` via the memoized JSON fetch.
- Poppins + Tabler already load app-wide.

## 3. Behaviours the port must not lose (inventory+critic highlights)

1. SIM single-clock maths verbatim: LOOP_M from cumulative arc-length, 6 laps, SPEED 1.35 m/s, opens mid-mission at 67%, battery 11→6 linear, `needed = max(1, ceil((1−p)·10))`, auto-restart at mission end.
2. Ready choreography: `.model-ready`/`.mapbox-ready` classes go on **`.frame`** (not body).
3. Follow-cam: `followHq1` killed by user dragstart, re-armed by selecting hq1.
4. tick() throttles: stats at 2 Hz (`lastStats`), nav camera at its own cadence (`tick._navCam`), cards patched by querySelector (NOT re-rendered).
5. Watchdog rebuild wipes `markers{}` map; callout marker refs recreated.
6. Camera-pane selection persists across robot switches (legacy quirk — parity).
7. Nav progress bar advances under the idle overlay (z-index quirk — parity, invisible harm).
8. Battery pill only when `battery != null` (hq3/hq8 have none); flat-story history header shows `battery ?? 0`.
9. Heading offset: default `headingOffsetDeg = 0`, `−180` baked into the Ry term (the README's "180 default" describes the OLD wiring — code wins).
10. Inert controls stay inert: drawer action button, hamburger, alerts "543", viewer Setting chip.
11. History event-dot click passes through the pointerdown seek first (order preserved by keeping both handlers).

## 4. Flagged decisions

| # | Decision |
|---|---|
| D1 | rAF shim scoped to the route (install/restore) — the ONLY intentional behaviour change class; documented |
| D2 | Two small legacy bugs fixed: history-map watchdog escape (`mapInited` set before the try → a constructor throw permanently disabled the map) and `followHq1` assignment made unconditional in select |
| D3 | Dead CSS rule `.hist-statebox` not ported |
| D4 | Everything else ports verbatim, including the demo quirks (§3.6, §3.7) |
| D5 | The legacy standalone file stays untouched and openable as before |

## 5. CSS

~1,244 lines ported verbatim into the screen stylesheet under `.robots-screen`,
ids → classes where Angular needs multiples; state colour system (blue `#3D75F4`,
amber `#D5941A`, pink `#F20E66`), drawer glass radius 22, card glows, scrubber.
