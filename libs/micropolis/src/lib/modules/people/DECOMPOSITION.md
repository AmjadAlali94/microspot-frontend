# STEP A — Decomposition: dashboard.js People hub (`ppl-*` + `idn-*`) → feature `people`

> §16 gate artifact. Source: 5-reader inventory (64 functions, 22 endpoints, 51 CSS
> classes) + completeness critic over `scripts/dashboard.js` (Known tab ~1740–2320,
> Detected tab ~2536–3195), `styles/dashboard.css` ~6013–6256, and the Flask/registry
> handlers. 2026-07-10. Structural template: detection-log + recordings features.

## 0. Shape

ONE lazy feature `people`, ONE route (`SLUGS.PEOPLE`), TWO tabs inside it —
**Known in system** (the trained dataset) and **Detected** (live entity-registry
identities). Active tab persists in localStorage `microspot_people_tab` (legacy key,
kept so the user's choice survives the migration). Each tab has its own Tier-C service;
the hub component swaps tab components. The legacy `#dashboard/identities` alias is
NOT ported (no nav shell yet — D6).

## 1. UI concerns → artifacts

### Hub
| Concern | Artifact |
|---|---|
| Screen shell, tab strip with live counts, tab persistence, route lifecycle | `PeopleComponent` (smart, `ViewEncapsulation.None` screen stylesheet) + `PeopleHubTabsComponent` (dumb) |

### Known tab (`DatasetService`)
| Concern | Artifact |
|---|---|
| Toolbar: client-side search, Refresh, **Add person**, model picker (only when ≥2 models; switch = confirm → full retrain), **Retrain** button with gold-pulse hot state `Retrain model (N new · M removed)` | `KnownToolbarComponent` |
| Result bar: `N people in dataset` + `M in model · P faceprints` + gold pending summary; legacy-engine hint | folded into table component |
| Table: thumb (`/dataset/photo?name=&i=0`, onerror placeholder), display name, Photos + gold `+N new` chip, Faceprints, badge **In model** (green) / **Needs training** (gold) | `KnownTableComponent` |
| Train progress strip + **1.5s poll with an IMMEDIATE first tick** (picks up an in-flight run on pane entry); states running/ok/err | strip in table area; poll in `DatasetService` |
| Review-before-training modal: photo groups per person, per-photo ✕ (confirm → `/dataset/photo/delete` → **re-fetch pending — indices SHIFT after every delete**), `Confirm & retrain` | `TrainReviewModalComponent` |
| Upload modal: two modes — Add person (new name + photos) / Add photos (name locked); **multipart FormData** `name` + `photos[]` (no JSON header) | `UploadModalComponent` |
| Detail drawer: big photo, status, chips (photos/faceprints), FULL photo grid (scroll 420px) with per-photo hover-✕ delete, **Add photos**, **Tracking file** → jump to Detected + open the entity (`/entities/by-name`; legacy waited for cards with a retry loop — port as: switch tab, then service-level `openByName` that resolves once cards arrive) | `KnownDetailComponent` |
| 15s auto-refresh, self-stopping (route + tab gates); ALSO stops the train poll on exit | `DatasetService.startAuto/stopAuto` |

### Detected tab (`IdentitiesService`)
| Concern | Artifact |
|---|---|
| Toolbar: filter select (All / Approved / Recognized (auto) / Unknown / On screen now), search (name or ID), Refresh, **Clear detected** (danger, confirm) | `DetectedToolbarComponent` |
| Review strip `Possible duplicates — N pending decision`: side-by-side compare (thumb+name+camera+time each side), similarity % (gold ≥80%), **Same person** / **Not the same** → `/matches/<id>/resolve`; shows first 8 | `MergeReviewComponent` |
| Table: thumb + name, permanent-ID chip (mono), status chip (confirmed→**Approved** green, probable→**Recognized** blue, else **Unknown** gray), visits + prints, last camera + time, LIVE dot, row actions (✓ confirm / ✗ not-them / ✎ name / 🗑 delete) | `DetectedTableComponent` |
| Suggested rows pinned on top + `N suggested — needs review` in the bar | in table component |
| Confirm / reject flows: ✓ → `/registry/<gid>/confirm`; ✗ → confirm() warning → `/registry/<gid>/reject` | service + table |
| Manual naming modal "Who is this?": card photo + name input with **datalist of dataset names** (`/dataset/people/detail` display names, fallback `/dataset/people`) → `/entities/<gid>/identity` | `NameModalComponent` |
| Detail drawer: hero photo + name + status + ID + chips (visits/prints/first/last), **Tracking log**: per-visit thumb/camera/duration/colours; active visit = LIVE badge + live-stream button; past visit ▶ → `/recordings/at` → clip at that second with the curtain isolating THIS person | `DetectedDetailComponent` |
| Player (both buttons) | **shared `PlaybackPlayerComponent`** — live: `{live:{wid}}` (wid from `/detections/cameras` live_wid); recording: `{lookup:{cameraId, epoch, gid}}` — offset seek + single-person curtain already built |
| Delete entity (row + drawer, confirm) → `/entities/<gid>/delete`; Clear detected → `/registry/clear_unknowns` | service |
| 5s auto-refresh, self-stopping; skipped while a modal/player is open (legacy parity) | `IdentitiesService.startAuto/stopAuto` |

## 2. Engine contract highlights (verified against Flask/registry source)

1. `GET /dataset/people/detail` → `{ok, people:[{name, display, photos, faceprints, enrolled, new_photos}], model_people, model_prints, has_model, pending_photos, pending_people, pending_removed, active_model, available_models}`. **404 = older engine** → fallback `GET /dataset/people` (names only) + `legacy` flag (feature-reduced UI, honest hint).
2. `POST /dataset/upload` — multipart `name` + `photos[]`; response `{ok, saved}` (+ note that training is needed).
3. `POST /dataset/train` body `{model?}` → kicks subprocess; `GET /dataset/train/status` → `{running, done, error, people, faceprints, photos_done, photos_total, secs}` (poll 1.5s, FIRST TICK IMMEDIATE; strip shows progress / `Model updated — N people · M faceprints` / failure).
4. `GET /dataset/pending` → per person the photo INDEXES the next training will learn (files newer than face_db.pkl, or all photos of an un-enrolled person). **Index = position in `_dataset_person_files` ordering — deleting shifts every later index; re-fetch after each delete.**
5. `GET /dataset/photo?name=&i=` → jpeg or 404-empty; `POST /dataset/photo/delete` `{name, i}`.
6. `GET /cards?type=person` → entity summaries: `{global_id, identity_name, identity_status, thumb…, live, last_camera, last_seen, visits, faceprints, upper_color, lower_color, suggested…}` (exact fields in the inventory JSON; verify at STEP C against the live engine).
7. `POST /registry/<gid>/confirm` / `/reject`; `POST /entities/<gid>/identity` `{name}` (merges into an existing named profile or upgrades in place); `POST /entities/<gid>/delete`; `POST /registry/clear_unknowns` (keeps dataset-known people).
8. `GET /matches/review/cards` → pending merge proposals (two sides + confidence); `POST /matches/<id>/resolve` `{accept}` — resolving an already-merged side can fail politely (legacy behaviour, surface the message).
9. `GET /entities/by-name?name=` → gid (CONFIRMED people only — the legacy limitation stands, documented).
10. Thumbs: `/entities/<gid>/thumb`, `/appearance/<id>/thumb` — 404 EMPTY body, `<img (error)>` only.
11. Live: `/detections/cameras` → `live_wid` per camera (already typed in detection-log models).

## 3. Flagged decisions

| # | Decision |
|---|---|
| D1 | switchMap single-flight in BOTH services (established pattern; legacy `loading` guards swallowed clicks) |
| D2 | One route `/people`, tabs internal with the LEGACY localStorage key — the `#dashboard/identities` alias deferred to the nav shell |
| D3 | Native confirm()/alert() stay (parity; team swaps later) |
| D4 | Dead legacy artifacts NOT ported: `idnSave`/`_idnSyncSaveBtn` (Save retired v1060), `idnRetrain` vestige, dead CSS chips `.idn-chip-confirmed/.idn-chip-suggested` |
| D5 | The v650/v1057 pointer-events allowlist and the z-index 10500 modal rule are LEGACY-CONTAINER workarounds — NOT ported (our screens don't live inside a pointer-events:none dashboard); modals get their own overlay stack like the shared player |
| D6 | Sidebar badges (people/identities counts) exposed on services, wiring deferred to the layout feature |
| D7 | Known-tab thumbs need the engine base — use `EngineDiscoveryService.base` reactively (legacy showed icon placeholders until proxy discovery; the port resolves at bootstrap so thumbs paint on first render) |
| D8 | `…Loading` first-paint placeholders on both tables (recordings pattern) |

## 4. CSS

Port `.ppl-*` + `.idn-*` + `.pplhub-*` blocks (~6013–6256) into the feature stylesheet,
scoped under `.ppl-screen` for generic names (recordings already ships `.rec-screen`-scoped
copies of `.dash-btn`/`.dash-table` etc. — people does the same; the shared player's CSS
is already global-safe). Gold pulse `idn-save-hot` animation comes along for the train
button. The spotlight canvas + `.rec-spot-wrap` rules are already in the shared player.
