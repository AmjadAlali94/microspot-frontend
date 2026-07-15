// libs/micropolis/src/lib/modules/map/core/building-stage.controller.ts
// Framework-free 3D STAGE controller — parity port of the legacy building
// stage (scripts/map-main.js `_bldStage*`: el/open/close/dispose 2299-2374 +
// 3021-3231, clay recipe 2804-2921, ghost city + ghost roads 2922-3020,
// floor elements `_bldStageSetFloor` 2470-2672; ghost-roads dataset path from
// scripts/dash-building3d.js `_homeGhostRoads` 2184-2287).
//
// DECOMPOSITION-2 §4 contracts encoded here:
//  1. Pose-match — the Three camera is initialised from the map's free-camera
//     position/altitude + map centre look-at + map fov, so the basemap
//     dissolves while the buildings stay put (v1074; Amjad rejects invented
//     camera moves).
//  2. FX come from localStorage `microspot_fx_settings_v699` (VERBATIM key)
//     with FX_DEFAULTS fallback — core/fx-values.ts `resolveFxValues()`.
//  3. Plan/footprint shared origin: plan elements map into the scene as
//     (east − cx, h, −(north − cy)) — no re-derivation (v1073 invariant).
//  4. Corner rounding runs on CLOSED rings only — the ring is closed before
//     `roundRing` or a square loses its last corner (v1075 fix).
//  5. Close = 0.32s dissolve + 450ms deferred dispose with the
//     cancel-on-reopen guard (v1093 crash fix — a fast badge re-click must
//     not let the stale timer dispose the freshly opened stage).
//  6. `updateMatrixWorld(true)` immediately after building the floor group
//     (v1092 — raycast vs stale matrices under rAF shims).
//
// Checkpoint 2a scope: raycast camera-dot clicks + the inline live card are
// checkpoint 2b — the dots still carry `userData.camIdx` and are collected in
// `floorDots` so 2b can wire them without touching the build.
import mapboxgl from 'mapbox-gl';
import * as THREE from 'three';
import {
  mergeGeometries,
  mergeVertices,
} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BuildingStageStore } from '../store/building-stage.store';
import { BuildingModel, BuildingPart } from './models/building.model';
import { FxValues, resolveFxValues } from './fx-values';
import { ghostSurroundings, lngLatToMeters } from './building-query';
import { buildBadgeImage } from './badge-assets';
import { GeoDatasetsService } from '../../shared-module/services/geo-datasets.service';
import { CameraStoreService } from '../../shared-module/services/camera-store.service';
import { PlanElement } from '../../camera-wizard/core/models/camera.model';

export interface BuildingStageDeps {
  map: () => mapboxgl.Map | null;
  store: BuildingStageStore;
  geo: GeoDatasetsService;
  cameraStore: CameraStoreService;
  /** fired once a close (or a failed open) has fully completed. */
  onClosed: () => void;
  /** 2b: a stationary tap (≤6px, v1092) hit a camera dot — its plan-element
   *  index. The shell selects it + opens the inline live card. */
  onCamTapped?: (idx: number) => void;
  /** 2b: end-of-render-loop hook — the shell ticks the live card here so it
   *  follows its dot every frame (legacy `st3.playTick`). */
  onFrame?: () => void;
  /** 2b: the built floor actually CHANGED (not just the selection) — legacy
   *  floor switch closes the inline live card. */
  onFloorSwitched?: () => void;
}

interface GhostRoad {
  pts: [number, number][];
  width: number;
}

interface OrbitState {
  r: number;
  theta: number;
  phi: number;
}

/** live scene state — legacy `st3` (one per open, torn down on dispose). */
interface StageState {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  cam: THREE.PerspectiveCamera;
  model: BuildingModel;
  cx: number;
  cy: number;
  ghosts: THREE.Object3D[];
  ghostAnimating: boolean;
  riseStart: number;
  raf: number;
  dragging: boolean;
  dragX: number;
  dragY: number;
  moved: number;
  orbit: OrbitState;
  applyOrbit: () => void;
  onResize: (() => void) | null;
  floorGrp: THREE.Group | null;
  floorDots: THREE.Object3D[];
  floorKey: string | null;
}

// The stage badge textures — the SAME glass badge the map paints
// (buildBadgeImage: blue #2563EB; gold #FFD60A for the selected pin). Loaded
// once per page (module-level, like legacy `_stageBadgeTex*`); when they
// resolve the floor elements rebuild themselves (v1096 async textures).
let stageBadgeTexStd: THREE.Texture | null = null;
let stageBadgeTexSel: THREE.Texture | null = null;
let stageBadgeLoading = false;

export class BuildingStageController {
  private host: HTMLElement;
  private deps: BuildingStageDeps;

  private stageEl: HTMLElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  /** v1093: pending deferred-dispose timer from close() — cancel on reopen. */
  private closeTimer: ReturnType<typeof setTimeout> | 0 = 0;
  private st: StageState | null = null;
  /** 2b: last floor a floor-group was built for — a rebuild with a DIFFERENT
   *  floor fires deps.onFloorSwitched (selection-only rebuilds do not). */
  private lastBuiltFloor: number | null = null;
  /** scratch vector for projectFloorDot — no per-frame allocation. */
  private projV = new THREE.Vector3();

  constructor(host: HTMLElement, deps: BuildingStageDeps) {
    this.host = host;
    this.deps = deps;
  }

  get isOpen(): boolean {
    return !!this.st && !this.closeTimer;
  }

  // ── open (legacy _bldStageOpen, 3021-3231) ─────────────────────────────────
  /** true = stage is live; false = init failed → the caller must fail SAFE
   *  back to the map (no .stage-on / .open / markOpen side effects). */
  open(model: BuildingModel): boolean {
    if (!model || !model.polys || !model.polys.length) return false;
    // v1093: cancel a pending close-dispose FIRST — a fast badge re-click
    // within the 450ms window must not dispose the freshly opened stage.
    if (this.closeTimer) {
      clearTimeout(this.closeTimer);
      this.closeTimer = 0;
    }
    this.disposeStage();
    const el = this.ensureEl();
    const canvas = this.canvas!;
    const map = this.deps.map();
    try {
      const fx = resolveFxValues();
      const W = window.innerWidth,
        H = window.innerHeight;
      const renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(W, H, false);
      // parity: legacy ran three r149 with the default LINEAR output
      // (no outputEncoding was ever set on the stage renderer) — 0.160
      // defaults to sRGB output, which would lift every FX-tuned colour.
      renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
      const scene = new THREE.Scene();
      // backdrop + fog from the MAP sliders — one colour so the horizon melts
      const bg = new THREE.Color().setHSL(
        fx.maphue / 360,
        fx.mapsat / 100,
        fx.mapl / 100
      );
      scene.background = bg.clone();
      scene.fog = new THREE.Fog(
        bg.clone(),
        Math.max(50, fx.fog * 0.17),
        fx.fog
      );
      // the dash viewer's studio rig: ambient + key + fill + FX rim + overhead
      scene.add(new THREE.AmbientLight(0xffffff, 0.55));
      const key = new THREE.DirectionalLight(0xffffff, 0.85);
      key.position.set(250, 600, 320);
      scene.add(key);
      const fill = new THREE.DirectionalLight(0xffffff, 0.3);
      fill.position.set(-300, 250, -200);
      scene.add(fill);
      const rim = new THREE.DirectionalLight(0xcfd8f0, (fx.rim / 100) * 0.45);
      rim.position.set(0, 200, -500);
      scene.add(rim);
      const over = new THREE.DirectionalLight(
        0xffffff,
        (fx.overhead / 100) * 1.0
      );
      over.position.set(0, 800, 0);
      over.target.position.set(0, 0, 0);
      scene.add(over);
      scene.add(over.target);
      // ground plane (hides the buried bevel bottoms, fades into the fog)
      const groundGeo = new THREE.PlaneGeometry(8000, 8000);
      groundGeo.rotateX(-Math.PI / 2);
      const groundMat = new THREE.MeshLambertMaterial({
        color: new THREE.Color().setHSL(
          fx.groundhue / 360,
          fx.groundsat / 100,
          fx.groundl / 100
        ),
        side: THREE.DoubleSide,
        fog: true,
      });
      const ground = new THREE.Mesh(groundGeo, groundMat);
      ground.position.y = -0.05;
      ground.renderOrder = -1;
      scene.add(ground);

      let minX = Infinity,
        maxX = -Infinity,
        minY = Infinity,
        maxY = -Infinity;
      for (const p of model.polys) {
        if (!p.ring) continue;
        for (const q of p.ring) {
          if (q[0] < minX) minX = q[0];
          if (q[0] > maxX) maxX = q[0];
          if (q[1] < minY) minY = q[1];
          if (q[1] > maxY) maxY = q[1];
        }
      }
      const cx = (minX + maxX) / 2,
        cy = (minY + maxY) / 2;
      const R = Math.hypot(maxX - minX, maxY - minY) / 2 || 10;

      // the focus building — the FX panel's Hue/Sat/Opacity/Round/Bevel
      this.addClay(scene, model.polys, {
        cx,
        cy,
        fallbackH: model.maxH,
        roundM: (fx.round / 100) * 2.0,
        bevelM: (fx.bevel / 100) * 2.0,
        minH: 0,
        h: fx.hue / 360,
        s: fx.sat / 100,
        l: 0.65,
        opacity: fx.body / 100,
        edgeOpacity: fx.edge / 100,
        eh: fx.hue / 360,
        es: (fx.sat / 100) * 0.85,
        el: 0.88,
        offset: true,
        order: 1,
      });

      // ghost city — the Surroundings sliders; queried FRESH on every open
      // (v1074), starts buried, rises radially (v1076/v1077)
      const surroundings = map
        ? ghostSurroundings(map, model.origin, model.polys)
        : [];
      const ghosts = this.addGhosts(scene, surroundings, {
        cx,
        cy,
        roundM: (fx.surrround / 100) * 2.0,
        bevelM: (fx.surrbevel / 100) * 2.0,
        minH: fx.surrh,
        h: fx.surrhue / 360,
        s: fx.surrsat / 100,
        l: fx.surrl / 100,
        opacity: fx.surr / 100,
        edgeOpacity: fx.surredge / 100,
        eh: fx.surrhue / 360,
        es: (fx.surrsat / 100) * 0.9,
        el: Math.max(0.05, fx.surrl / 100 - 0.08),
      });

      // camera pose = the Mapbox pose at the moment of the switch, so the
      // scene appears at the same angle + zoom and nothing jumps (v1074)
      let target = new THREE.Vector3(0, 0, 0);
      const orbit: OrbitState = {
        r: Math.max(R * 3.6, model.maxH * 2.0, 30),
        theta: Math.PI / 4,
        phi: 0.98,
      };
      let fovDeg = 36.87;
      try {
        const tf = (map as unknown as { transform?: { fov?: number } } | null)
          ?.transform?.fov;
        if (typeof tf === 'number' && tf > 0)
          fovDeg = tf < 3.2 ? (tf * 180) / Math.PI : tf;
      } catch {
        /* transform internal — keep the default */
      }
      try {
        if (!map) throw new Error('no map');
        const o = model.origin;
        const Re = 6378137,
          la = (o.lat * Math.PI) / 180;
        const ll2m = (lng: number, lat: number) => ({
          x: (((lng - o.lng) * Math.PI) / 180) * Re * Math.cos(la),
          y: (((lat - o.lat) * Math.PI) / 180) * Re,
        });
        const c = map.getCenter();
        const mc = ll2m(c.lng, c.lat);
        target = new THREE.Vector3(mc.x - cx, 0, -(mc.y - cy));
        const fcam = map.getFreeCameraOptions();
        const cll = fcam.position!.toLngLat();
        const alt = fcam.position!.toAltitude();
        const mm = ll2m(cll.lng, cll.lat);
        const v = new THREE.Vector3(
          mm.x - cx - target.x,
          alt - target.y,
          -(mm.y - cy) - target.z
        );
        const r = v.length();
        if (r > 5 && isFinite(r)) {
          orbit.r = r;
          orbit.phi = Math.max(
            0.02,
            Math.acos(Math.min(1, Math.max(-1, v.y / r)))
          );
          orbit.theta = Math.atan2(v.x, v.z);
        }
      } catch {
        /* map gone mid-open — fall back to the default framing orbit */
      }
      // wheel-zoom cap FIXED from the initial pose — the v1073 per-event
      // doubling bug stays fixed: r0 is captured exactly once.
      const r0 = orbit.r;
      const cam3 = new THREE.PerspectiveCamera(
        fovDeg,
        W / H,
        0.5,
        Math.max(orbit.r * 14, fx.fog * 1.8, 6000)
      );
      const applyOrbit = () => {
        const sp = Math.sin(orbit.phi),
          cp = Math.cos(orbit.phi);
        cam3.position.set(
          target.x + orbit.r * sp * Math.sin(orbit.theta),
          target.y + orbit.r * cp,
          target.z + orbit.r * sp * Math.cos(orbit.theta)
        );
        cam3.lookAt(target);
      };
      applyOrbit();

      const st3: StageState = {
        renderer,
        scene,
        cam: cam3,
        model,
        cx,
        cy,
        ghosts,
        ghostAnimating: ghosts.length > 0,
        riseStart: performance.now(),
        raf: 0,
        dragging: false,
        dragX: 0,
        dragY: 0,
        moved: 0,
        orbit,
        applyOrbit,
        onResize: null,
        floorGrp: null,
        floorDots: [],
        floorKey: null,
      };

      // ghost roads — lazy (F3): the 43MB roads geometry loads on first
      // stage open; silent skip while loading, ribbons attach when ready.
      this.addRoadsLazy(st3);

      // orbit drag + wheel zoom (raycast click-select is checkpoint 2b —
      // `moved` click-vs-drag bookkeeping is kept so 2b only adds the tap)
      canvas.onpointerdown = (e: PointerEvent) => {
        st3.dragging = true;
        st3.dragX = e.clientX;
        st3.dragY = e.clientY;
        st3.moved = 0; // v1092: click-vs-drag
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          /* capture unsupported */
        }
      };
      canvas.onpointermove = (e: PointerEvent) => {
        if (!st3.dragging) return;
        st3.moved =
          (st3.moved || 0) +
          Math.abs(e.clientX - st3.dragX) +
          Math.abs(e.clientY - st3.dragY);
        orbit.theta -= (e.clientX - st3.dragX) * 0.006;
        orbit.phi = Math.min(
          1.48,
          Math.max(0.05, orbit.phi - (e.clientY - st3.dragY) * 0.004)
        );
        st3.dragX = e.clientX;
        st3.dragY = e.clientY;
        applyOrbit();
      };
      canvas.onpointerup = canvas.onpointercancel = (e: PointerEvent) => {
        const wasDrag = (st3.moved || 0) > 6;
        st3.dragging = false;
        // v1092 (2b): a stationary tap raycasts the camera dots — hitting one
        // selects it everywhere and plays it inline right at the dot.
        if (
          wasDrag ||
          e.type !== 'pointerup' ||
          !st3.floorDots.length ||
          !this.deps.onCamTapped
        )
          return;
        try {
          const rc = canvas.getBoundingClientRect();
          const ndc = new THREE.Vector2(
            ((e.clientX - rc.left) / rc.width) * 2 - 1,
            -((e.clientY - rc.top) / rc.height) * 2 + 1
          );
          const rayc = new THREE.Raycaster();
          rayc.setFromCamera(ndc, cam3);
          const hits = rayc.intersectObjects(st3.floorDots, false);
          if (!hits.length) return;
          const idx = hits[0].object.userData['camIdx'];
          if (typeof idx === 'number') this.deps.onCamTapped(idx);
        } catch {
          /* raycast best-effort — a miss is just a miss */
        }
      };
      canvas.onwheel = (e: WheelEvent) => {
        e.preventDefault();
        orbit.r = Math.min(
          r0 * 8,
          Math.max(Math.max(R * 1.15, 10), orbit.r * (1 + e.deltaY * 0.0012))
        );
        applyOrbit();
      };
      st3.onResize = () => {
        const w2 = window.innerWidth,
          h2 = window.innerHeight;
        renderer.setSize(w2, h2, false);
        cam3.aspect = w2 / h2;
        cam3.updateProjectionMatrix();
      };
      window.addEventListener('resize', st3.onResize);
      this.st = st3;

      const loop = () => {
        if (this.st !== st3) return;
        if (st3.ghostAnimating) {
          const el2 = performance.now() - st3.riseStart;
          let allDone = true;
          for (const m of st3.ghosts) {
            const ud = m.userData as { riseDelay?: number; targetOp?: number };
            const t = Math.max(
              0,
              Math.min(1, (el2 - 200 - (ud.riseDelay || 0)) / 400)
            );
            const ease =
              t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
            m.scale.y = Math.max(0.001, ease);
            const mat = (m as THREE.Mesh).material as
              | THREE.Material
              | undefined;
            if (mat)
              (mat as THREE.MeshLambertMaterial).opacity =
                ease * (ud.targetOp != null ? ud.targetOp : 1);
            if (t < 1) allDone = false;
          }
          if (allDone) {
            st3.ghostAnimating = false;
            for (const m of st3.ghosts) {
              m.scale.y = 1;
              const ud = m.userData as { targetOp?: number };
              const mat = (m as THREE.Mesh).material as
                | THREE.Material
                | undefined;
              if (mat)
                (mat as THREE.MeshLambertMaterial).opacity =
                  ud.targetOp != null ? ud.targetOp : 1;
            }
          }
        }
        // 2b: the live card follows its dot every frame (legacy playTick)
        if (this.deps.onFrame) this.deps.onFrame();
        renderer.render(scene, cam3);
        st3.raf = requestAnimationFrame(loop);
      };
      loop();

      // initial slab + division + dots for the store's floor/selection
      this.buildFloorGroup();

      // dissolve-in 0.32s (class for the ported CSS; inline opacity so the
      // dissolve works standalone too)
      el.style.display = 'block';
      // force a style flush so the opacity transition actually runs
      void el.offsetWidth;
      el.classList.add('open');
      el.style.opacity = '1';
      return true;
    } catch (e) {
      console.warn(
        '[bld-stage] stage init failed:',
        (e as Error | null)?.message
      );
      this.disposeStage();
      if (el) {
        el.classList.remove('open');
        el.style.opacity = '0';
        el.style.display = 'none';
      }
      this.deps.onClosed();
      return false;
    }
  }

  /** v1093 at the COMPONENT level too: a reopen kicked while the deferred
   *  dispose is pending must cancel it BEFORE the (possibly slow) model load —
   *  open() cancels it as well, but open() only runs after the load resolves,
   *  and a timer firing mid-load resets the smart component's fresh state. */
  cancelPendingClose(): void {
    if (this.closeTimer) {
      clearTimeout(this.closeTimer);
      this.closeTimer = 0;
    }
  }

  // ── close (legacy _bldStageClose: 0.32s dissolve + 450ms deferred dispose) ─
  close(): void {
    // safe when nothing is open (the failed-model-load cleanup calls close()
    // unconditionally) — don't arm a pointless dispose timer + onClosed.
    if (!this.st && !this.closeTimer) return;
    const el = this.stageEl;
    if (el) {
      el.classList.remove('open');
      el.style.opacity = '0';
    }
    // v1093: keep the timer id — a fast badge re-click within 450ms must not
    // let this stale timer dispose the freshly opened stage (dead overlay).
    if (this.closeTimer) clearTimeout(this.closeTimer);
    this.closeTimer = setTimeout(() => {
      this.closeTimer = 0;
      this.disposeStage();
      if (this.stageEl) this.stageEl.style.display = 'none';
      this.deps.onClosed();
    }, 450);
  }

  /** route leave — immediate teardown, no dissolve, no onClosed. */
  destroy(): void {
    if (this.closeTimer) {
      clearTimeout(this.closeTimer);
      this.closeTimer = 0;
    }
    this.disposeStage();
    if (this.stageEl) {
      try {
        this.stageEl.remove();
      } catch {
        /* already detached */
      }
      this.stageEl = null;
      this.canvas = null;
    }
  }

  // ── floor elements (legacy _bldStageSetFloor, 2470-2672) ───────────────────
  /** re-read store floor/selIdx and rebuild the floor group (key floor:sel). */
  setFloor(): void {
    this.buildFloorGroup();
  }

  /** 2b: project a camera dot (by its plan-element index) through the stage
   *  camera to screen px — the live card's anchor, re-read every frame.
   *  Anchored 2.4m ABOVE the dot (legacy v1092/v1096: clears the biggest
   *  badge sprite). Null = no stage / no such dot / behind the camera. */
  projectFloorDot(idx: number): { x: number; y: number } | null {
    const t = this.st;
    if (!t) return null;
    const dot = t.floorDots.find((d) => d.userData['camIdx'] === idx);
    if (!dot) return null;
    const v = this.projV;
    dot.getWorldPosition(v);
    v.y += 2.4;
    v.project(t.cam);
    if (v.z > 1) return null; // behind the camera — the card hides
    return {
      x: (v.x * 0.5 + 0.5) * window.innerWidth,
      y: (-v.y * 0.5 + 0.5) * window.innerHeight,
    };
  }

  private buildFloorGroup(): void {
    const t = this.st;
    if (!t) return;
    const fl = this.deps.store.floor();
    const sel = this.deps.store.selIdx();
    const key = fl + ':' + sel;
    if (t.floorKey === key) return; // nothing changed
    t.floorKey = key;
    // 2b: the FLOOR itself changed (not just selection / badge-texture
    // rebuilds) → the shell closes the inline live card (legacy rule).
    if (this.lastBuiltFloor != null && this.lastBuiltFloor !== fl) {
      try {
        this.deps.onFloorSwitched?.();
      } catch {
        /* shell hook best-effort */
      }
    }
    this.lastBuiltFloor = fl;
    if (t.floorGrp) {
      t.scene.remove(t.floorGrp);
      try {
        t.floorGrp.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (mesh.geometry) mesh.geometry.dispose();
          const m = mesh.material as
            | THREE.Material
            | THREE.Material[]
            | undefined;
          if (m)
            (Array.isArray(m) ? m : [m]).forEach((x) => {
              try {
                x.dispose();
              } catch {
                /* disposed */
              }
            });
        });
      } catch {
        /* traverse best-effort */
      }
      t.floorGrp = null;
    }
    t.floorDots = [];
    const fc = Math.max(1, t.model.floorCount || 1);
    if (!fl || fl < 1 || fl > fc) return;
    const fh = t.model.maxH / fc;
    const base = (fl - 1) * fh,
      top = fl * fh;
    const grp = new THREE.Group();
    // v1094: the slab wears the DASHBOARD VIEWER's saved slab colour — same
    // FX store, same MeshBasic recipe, so whatever pink Amjad tuned there
    // lights the stage floor too.
    const fx = resolveFxValues();
    const slabHue = fx.slabhue / 360;
    const slabSat = fx.slabsat / 100;
    const slabL = fx.slabl / 100;
    // v1098: the clay body is transparent but WRITES DEPTH — the whole floor
    // band is X-RAY (depthTest off, like the camera badges) so the colour
    // glows THROUGH the building from any angle.
    const slabMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color().setHSL(slabHue, slabSat, slabL),
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
      depthTest: false,
    });
    const slabEdge = new THREE.LineBasicMaterial({
      color: new THREE.Color().setHSL(
        slabHue,
        slabSat * 0.85,
        Math.min(0.95, slabL + 0.1)
      ),
      transparent: true,
      opacity: 0.85,
      depthTest: false,
    });
    for (const p of t.model.polys) {
      if (!p.ring || p.ring.length < 3) continue;
      if (!(p.height > base && (p.minHeight || 0) < top)) continue;
      const b0 = Math.max(base, p.minHeight || 0),
        t0 = Math.min(top, p.height);
      if (t0 - b0 < 0.05) continue;
      const geo = new THREE.ExtrudeGeometry(this.shapeFor(p.ring, t.cx, t.cy), {
        depth: t0 - b0,
        bevelEnabled: false,
      });
      const mesh = new THREE.Mesh(geo, slabMat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = b0;
      mesh.renderOrder = 24;
      grp.add(mesh);
      const line = new THREE.LineSegments(
        new THREE.EdgesGeometry(geo, 24),
        slabEdge
      );
      line.rotation.x = -Math.PI / 2;
      line.position.y = b0;
      line.renderOrder = 25;
      grp.add(line);
    }
    // the floor's DIVISION — walls / rooms / stairs from the plan; X-RAY too
    // (v1098). Plans + footprint share the editor-session origin (v1073):
    // element (x, y) → scene (x − cx, h, −(y − cy)).
    const gId = String(t.model.gId);
    // home-plans: real + synthetic dummy-tower plans (legacy _bldHomePlans)
    const plans = this.deps.cameraStore.getHomePlans(gId);
    const els: PlanElement[] = plans[String(fl)] || [];
    const yl = base + 0.15;
    const V = (x: number, y: number) =>
      new THREE.Vector3(x - t.cx, yl, -(y - t.cy));
    const wallPts: THREE.Vector3[] = [],
      stairPts: THREE.Vector3[] = [];
    const divOrder = <T extends THREE.Object3D>(o: T): T => {
      o.renderOrder = 26;
      return o;
    };
    const num = (e: PlanElement, k: string): number | null => {
      const v = e[k];
      return typeof v === 'number' ? v : null;
    };
    for (const e of els) {
      if (!e) continue;
      if (e.type === 'wall' && num(e, 'x1') != null) {
        wallPts.push(
          V(num(e, 'x1')!, num(e, 'y1')!),
          V(num(e, 'x2')!, num(e, 'y2')!)
        );
      } else if (e.type === 'stairs' && num(e, 'x1') != null) {
        stairPts.push(
          V(num(e, 'x1')!, num(e, 'y1')!),
          V(num(e, 'x2')!, num(e, 'y2')!)
        );
      } else if (e.type === 'room') {
        const ring = e['ring'] as [number, number][] | undefined;
        if (ring && ring.length >= 3) {
          const loop = new THREE.LineLoop(
            new THREE.BufferGeometry().setFromPoints(
              ring.map((q) => V(q[0], q[1]))
            ),
            new THREE.LineBasicMaterial({
              color: 0x7fa4f8,
              transparent: true,
              opacity: 0.35,
              depthTest: false,
            })
          );
          grp.add(divOrder(loop));
        }
      }
    }
    if (wallPts.length) {
      grp.add(
        divOrder(
          new THREE.LineSegments(
            new THREE.BufferGeometry().setFromPoints(wallPts),
            new THREE.LineBasicMaterial({
              color: 0xffffff,
              transparent: true,
              opacity: 0.5,
              depthTest: false,
            })
          )
        )
      );
    }
    if (stairPts.length) {
      grp.add(
        divOrder(
          new THREE.LineSegments(
            new THREE.BufferGeometry().setFromPoints(stairPts),
            new THREE.LineBasicMaterial({
              color: 0xf59e0b,
              transparent: true,
              opacity: 0.55,
              depthTest: false,
            })
          )
        )
      );
    }
    // camera dots — X-RAY (v1073: visible through walls), the selected one
    // gold and bigger, the rest green→blue glass sprites; userData carries
    // the element index (raycast wiring is checkpoint 2b). v1094: every dot
    // gets the RED heading triangle (editor convention: rotation = degrees
    // CW from north → direction (sinθ, 0, −cosθ)); the SELECTED camera
    // shows its FULL FOV wedge. v1096: the pins ARE the map's glass badges
    // (buildBadgeImage sprites, hairline stem) once the async textures land.
    const dotY = base + Math.min(fh * 0.72, Math.max(fh - 0.3, 0.3));
    const badgesReady = this.ensureBadgeTextures();
    els.forEach((e, i) => {
      if (!e || e.type !== 'camera') return;
      const isSel = i === sel;
      const ex = typeof e.x === 'number' ? e.x : 0;
      const ey = typeof e.y === 'number' ? e.y : 0;
      const px = ex - t.cx,
        pz = -(ey - t.cy);
      let dot: THREE.Object3D;
      if (badgesReady) {
        dot = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: isSel ? stageBadgeTexSel : stageBadgeTexStd,
            transparent: true,
            depthTest: false,
          })
        );
        const s = isSel ? 4.8 : 3.6;
        dot.scale.set(s, s, 1);
        grp.add(
          new THREE.Line(
            new THREE.BufferGeometry().setFromPoints([
              new THREE.Vector3(px, base + 0.05, pz),
              new THREE.Vector3(px, dotY - s * 0.26, pz),
            ]),
            new THREE.LineBasicMaterial({
              color: 0xffffff,
              transparent: true,
              opacity: 0.3,
              depthTest: false,
            })
          )
        );
      } else {
        dot = new THREE.Mesh(
          new THREE.SphereGeometry(isSel ? 0.95 : 0.6, 18, 14),
          new THREE.MeshBasicMaterial({
            color: isSel ? 0xffd60a : 0x2563eb,
            transparent: true,
            opacity: 0.95,
            depthTest: false,
          })
        );
      }
      dot.position.set(px, dotY, pz);
      dot.renderOrder = 30;
      dot.userData['camIdx'] = i;
      grp.add(dot);
      t.floorDots.push(dot);
      const a0 = ((e.rotation || 0) * Math.PI) / 180; // CW from north
      const dirX = Math.sin(a0),
        dirZ = -Math.cos(a0);
      const perX = Math.cos(a0),
        perZ = Math.sin(a0); // right-hand perpendicular
      const rr0 = isSel ? 1.15 : 0.8;
      const triGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(
          px + dirX * (rr0 + 1.5),
          dotY,
          pz + dirZ * (rr0 + 1.5)
        ),
        new THREE.Vector3(
          px + dirX * rr0 + perX * 0.55,
          dotY,
          pz + dirZ * rr0 + perZ * 0.55
        ),
        new THREE.Vector3(
          px + dirX * rr0 - perX * 0.55,
          dotY,
          pz + dirZ * rr0 - perZ * 0.55
        ),
      ]);
      triGeo.setIndex([0, 1, 2]);
      triGeo.computeVertexNormals();
      const tri = new THREE.Mesh(
        triGeo,
        new THREE.MeshBasicMaterial({
          color: 0xf20f66,
          transparent: true,
          opacity: 0.95,
          side: THREE.DoubleSide,
          depthTest: false,
        })
      );
      tri.renderOrder = 30;
      grp.add(tri);
      if (isSel) {
        // full FOV wedge
        const fov = (Math.max(10, Math.min(170, e.fov || 70)) * Math.PI) / 180;
        const rng = Math.max(2, e.range || 8);
        const steps = 14;
        const fan = [new THREE.Vector3(px, dotY - 0.05, pz)];
        for (let s = 0; s <= steps; s++) {
          const a = a0 - fov / 2 + (fov * s) / steps;
          fan.push(
            new THREE.Vector3(
              px + rng * Math.sin(a),
              dotY - 0.05,
              pz - rng * Math.cos(a)
            )
          );
        }
        const fanGeo = new THREE.BufferGeometry().setFromPoints(fan);
        const idx: number[] = [];
        for (let s = 1; s < fan.length - 1; s++) idx.push(0, s, s + 1);
        fanGeo.setIndex(idx);
        fanGeo.computeVertexNormals();
        const wedge = new THREE.Mesh(
          fanGeo,
          new THREE.MeshBasicMaterial({
            color: 0xffd60a,
            transparent: true,
            opacity: 0.16,
            side: THREE.DoubleSide,
            depthTest: false,
          })
        );
        wedge.renderOrder = 28;
        grp.add(wedge);
        const rimLine = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(
            fan.slice(1).concat([fan[0], fan[1]])
          ),
          new THREE.LineBasicMaterial({
            color: 0xffd60a,
            transparent: true,
            opacity: 0.5,
            depthTest: false,
          })
        );
        rimLine.renderOrder = 29;
        grp.add(rimLine);
      }
    });
    t.scene.add(grp);
    grp.updateMatrixWorld(true); // v1092: dots raycastable immediately, not next frame
    t.floorGrp = grp;
  }

  private ensureBadgeTextures(): boolean {
    if (stageBadgeTexStd && stageBadgeTexSel) return true;
    if (!stageBadgeLoading) {
      stageBadgeLoading = true;
      void Promise.all([
        buildBadgeImage('#2563EB'),
        buildBadgeImage('#FFD60A'),
      ]).then(([b, g2]) => {
        if (b) {
          stageBadgeTexStd = new THREE.Texture(b);
          stageBadgeTexStd.needsUpdate = true;
        }
        if (g2) {
          stageBadgeTexSel = new THREE.Texture(g2);
          stageBadgeTexSel.needsUpdate = true;
        }
        const t = this.st;
        if (t && stageBadgeTexStd && stageBadgeTexSel) {
          t.floorKey = null; // force a rebuild with the badges
          try {
            this.buildFloorGroup();
          } catch {
            /* rebuild best-effort */
          }
        }
      });
    }
    return false;
  }

  // ── clay recipe (legacy _bldStageGeo/_bldStageMerge/_bldStageAddClay) ──────
  /** legacy dash-building3d roundRing — expects a CLOSED ring (v1075). */
  private roundRing(
    ring: [number, number][],
    radiusM: number
  ): [number, number][] {
    if (radiusM <= 0 || ring.length < 4) return ring;
    const n = ring.length - 1; // last point repeats the first
    const out: [number, number][] = [];
    const SEGMENTS = 5; // arc tessellation
    for (let i = 0; i < n; i++) {
      const prev = ring[(i - 1 + n) % n];
      const curr = ring[i];
      const next = ring[(i + 1) % n];
      const vpx = prev[0] - curr[0],
        vpy = prev[1] - curr[1];
      const vnx = next[0] - curr[0],
        vny = next[1] - curr[1];
      const lp = Math.hypot(vpx, vpy);
      const ln = Math.hypot(vnx, vny);
      if (lp < 0.05 || ln < 0.05) {
        out.push(curr);
        continue;
      }
      const offset = Math.min(radiusM, lp * 0.4, ln * 0.4);
      const p1x = curr[0] + (vpx / lp) * offset;
      const p1y = curr[1] + (vpy / lp) * offset;
      const p2x = curr[0] + (vnx / ln) * offset;
      const p2y = curr[1] + (vny / ln) * offset;
      for (let s = 0; s <= SEGMENTS; s++) {
        const tt = s / SEGMENTS;
        const omt = 1 - tt;
        out.push([
          omt * omt * p1x + 2 * omt * tt * curr[0] + tt * tt * p2x,
          omt * omt * p1y + 2 * omt * tt * curr[1] + tt * tt * p2y,
        ]);
      }
    }
    out.push(out[0]); // close ring
    return out;
  }

  private shapeFor(
    ring: [number, number][],
    cx: number,
    cy: number
  ): THREE.Shape {
    const sh = new THREE.Shape();
    ring.forEach((q, i) => {
      if (i) sh.lineTo(q[0] - cx, q[1] - cy);
      else sh.moveTo(q[0] - cx, q[1] - cy);
    });
    return sh;
  }

  /** one building part, dash recipe: shifted ring → rounded corners → extrude
   *  with top bevel, buried 5 m so the bevelled bottom hides under the ground */
  private stageGeo(
    ring: [number, number][],
    minH: number,
    height: number,
    cx: number,
    cy: number,
    roundM: number,
    bevelM: number
  ): THREE.ExtrudeGeometry {
    let r: [number, number][] = ring.map((q) => [q[0] - cx, q[1] - cy]);
    // v1075: roundRing expects a CLOSED ring (last point repeats the first) —
    // an open ring silently loses its last corner (a square becomes a wedge)
    if (
      r.length >= 3 &&
      (r[0][0] !== r[r.length - 1][0] || r[0][1] !== r[r.length - 1][1])
    ) {
      r = r.concat([[r[0][0], r[0][1]]]);
    }
    if (roundM > 0) r = this.roundRing(r, roundM);
    const sh = new THREE.Shape();
    sh.moveTo(r[0][0], r[0][1]);
    for (let i = 1; i < r.length; i++) sh.lineTo(r[i][0], r[i][1]);
    const totalDepth = Math.max((height || 30) - (minH || 0), 1);
    const bevelT = Math.min(bevelM, totalDepth * 0.2);
    const BURY = 5.0;
    const geo = new THREE.ExtrudeGeometry(sh, {
      depth: Math.max(totalDepth + BURY - bevelT * 2, 0.5),
      bevelEnabled: bevelT > 0.01,
      bevelThickness: Math.max(bevelT, 0.01),
      bevelSize: bevelT * 0.7,
      bevelOffset: 0,
      bevelSegments: bevelT > 0.5 ? 4 : 3,
    });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, (minH || 0) + bevelT - BURY, 0);
    return geo;
  }

  /** merge parts + smooth corner shading, exactly like buildBodyMeshes */
  private mergeGeos(geos: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
    if (!geos.length) return null;
    let merged = mergeGeometries(geos);
    if (merged) {
      merged.deleteAttribute('normal');
      merged.deleteAttribute('uv');
      merged = mergeVertices(merged, 0.05);
      merged.computeVertexNormals();
    }
    return merged;
  }

  private addClay(
    scene: THREE.Scene,
    polys: BuildingPart[],
    opts: {
      cx: number;
      cy: number;
      fallbackH?: number;
      roundM: number;
      bevelM: number;
      minH: number;
      h: number;
      s: number;
      l: number;
      opacity: number;
      edgeOpacity: number;
      eh: number;
      es: number;
      el: number;
      offset?: boolean;
      order?: number;
    }
  ): void {
    const geos: THREE.BufferGeometry[] = [],
      edgeGeos: THREE.BufferGeometry[] = [];
    for (const p of polys) {
      if (!p.ring || p.ring.length < 3) continue;
      if ((p.height || 30) - (p.minHeight || 0) < (opts.minH || 0)) continue;
      try {
        const geo = this.stageGeo(
          p.ring,
          p.minHeight || 0,
          p.height || opts.fallbackH || 30,
          opts.cx,
          opts.cy,
          opts.roundM,
          opts.bevelM
        );
        geos.push(geo);
        if (opts.edgeOpacity > 0)
          edgeGeos.push(new THREE.EdgesGeometry(geo, 30));
      } catch {
        /* degenerate ring — skip the part */
      }
    }
    if (!geos.length) return;
    const merged = this.mergeGeos(geos);
    const mat = new THREE.MeshLambertMaterial({
      color: new THREE.Color().setHSL(opts.h, opts.s, opts.l),
      transparent: opts.opacity < 1,
      opacity: opts.opacity,
      side: THREE.DoubleSide,
      fog: true,
      polygonOffset: !!opts.offset,
      polygonOffsetFactor: opts.offset ? -1 : 0,
      polygonOffsetUnits: opts.offset ? -1 : 0,
    });
    if (merged) {
      const mesh = new THREE.Mesh(merged, mat);
      mesh.renderOrder = opts.order || 0;
      scene.add(mesh);
      geos.forEach((g) => g.dispose());
    } else {
      for (const g of geos) {
        const mesh = new THREE.Mesh(g, mat);
        mesh.renderOrder = opts.order || 0;
        scene.add(mesh);
      }
    }
    if (edgeGeos.length) {
      const edgeMat = new THREE.LineBasicMaterial({
        color: new THREE.Color().setHSL(opts.eh, opts.es, opts.el),
        transparent: true,
        opacity: opts.edgeOpacity,
        fog: true,
      });
      const mergedE = mergeGeometries(edgeGeos);
      if (mergedE) {
        const lines = new THREE.LineSegments(mergedE, edgeMat);
        lines.renderOrder = (opts.order || 0) + 1;
        scene.add(lines);
        edgeGeos.forEach((g) => g.dispose());
      } else {
        for (const g of edgeGeos) {
          const lines = new THREE.LineSegments(g, edgeMat);
          lines.renderOrder = (opts.order || 0) + 1;
          scene.add(lines);
        }
      }
    }
  }

  // ── ghost city radial rise (legacy _bldStageAddGhosts, v1076/v1077) ────────
  private addGhosts(
    scene: THREE.Scene,
    list: BuildingPart[],
    opts: {
      cx: number;
      cy: number;
      roundM: number;
      bevelM: number;
      minH: number;
      h: number;
      s: number;
      l: number;
      opacity: number;
      edgeOpacity: number;
      eh: number;
      es: number;
      el: number;
    }
  ): THREE.Object3D[] {
    const entries: { p: BuildingPart; dist: number }[] = [];
    for (const p of list) {
      if (!p.ring || p.ring.length < 3) continue;
      if ((p.height || 30) - (p.minHeight || 0) < (opts.minH || 0)) continue;
      let sx = 0,
        sy = 0;
      for (const q of p.ring) {
        sx += q[0];
        sy += q[1];
      }
      entries.push({
        p,
        dist: Math.hypot(
          sx / p.ring.length - opts.cx,
          sy / p.ring.length - opts.cy
        ),
      });
    }
    entries.sort((a, b) => a.dist - b.dist); // nearest rises first
    // v1077: same-coloured slabs made the ripple unreadable — every building
    // MATERIALISES as it rises: its own material clone starts at opacity zero
    // and fades up to the FX visibility in step with the climb.
    const matTpl = new THREE.MeshLambertMaterial({
      color: new THREE.Color().setHSL(opts.h, opts.s, opts.l),
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      fog: true,
    });
    const edgeTpl =
      opts.edgeOpacity > 0
        ? new THREE.LineBasicMaterial({
            color: new THREE.Color().setHSL(opts.eh, opts.es, opts.el),
            transparent: true,
            opacity: 0,
            fog: true,
          })
        : null;
    const meshes: THREE.Object3D[] = [];
    entries.forEach((en, i) => {
      try {
        const geo = this.stageGeo(
          en.p.ring,
          en.p.minHeight || 0,
          en.p.height || 30,
          opts.cx,
          opts.cy,
          opts.roundM,
          opts.bevelM
        );
        const mesh = new THREE.Mesh(geo, matTpl.clone());
        mesh.userData['riseDelay'] = i * 8; // dash ANIM_SURR_STAGGER_MS
        mesh.userData['targetOp'] = opts.opacity;
        mesh.scale.y = 0.001; // buried until its turn
        scene.add(mesh);
        meshes.push(mesh);
        if (edgeTpl) {
          const lines = new THREE.LineSegments(
            new THREE.EdgesGeometry(geo, 30),
            edgeTpl.clone()
          );
          lines.userData['riseDelay'] = mesh.userData['riseDelay'];
          lines.userData['targetOp'] = opts.edgeOpacity;
          lines.scale.y = 0.001;
          scene.add(lines);
          meshes.push(lines);
        }
      } catch {
        /* degenerate ring — skip */
      }
    });
    matTpl.dispose();
    if (edgeTpl) edgeTpl.dispose();
    return meshes;
  }

  // ── ghost roads (dash _homeGhostRoads primary path + _bldStageAddRoads) ────
  /** F3: the roads geometry (43MB) loads lazily on first stage open — silent
   *  skip while loading; ribbons attach to the STILL-CURRENT stage on arrival. */
  private addRoadsLazy(st: StageState): void {
    const build = () => {
      if (this.st !== st) return; // stage closed/reopened while loading
      try {
        const roads = this.collectRoads(st.model.origin);
        this.buildRoadRibbons(st, roads);
      } catch {
        /* silent skip on failure — roads are decorative */
      }
    };
    if (Object.keys(this.deps.geo.geom).length) {
      build();
    } else {
      this.deps.geo
        .loadRoads()
        .then(build)
        .catch(() => undefined);
    }
  }

  /** dash-building3d _homeGhostRoads primary path: the bundled roads dataset
   *  (±700m lng/lat prefilter over ~174k roads), real widths from meta /
   *  HW_DEFAULT_WIDTH, hard caps 260 roads / 14k vertices. (The legacy Mapbox
   *  querySourceFeatures fallbacks are not ported — the dataset IS the
   *  service's source; a failed fetch just means no roads, silently.) */
  private collectRoads(origin: { lng: number; lat: number }): GhostRoad[] {
    const roads: GhostRoad[] = [];
    const G = this.deps.geo.geom;
    // cheap lng/lat pre-filter — only lines near the building get the metre
    // conversion at all
    const dLat = 700 / 111320;
    const dLng =
      700 / (111320 * Math.cos(((origin.lat || 25) * Math.PI) / 180));
    const near = (c: [number, number] | undefined) =>
      !!c &&
      Math.abs(c[0] - origin.lng) < dLng &&
      Math.abs(c[1] - origin.lat) < dLat;
    let budget = 14000;
    for (const rId in G) {
      const g = G[rId];
      if (!g || !g[1]) continue;
      const hwIdx = g[0];
      const width = this.deps.geo.roadWidthMeters(String(rId), hwIdx);
      for (const line of g[1]) {
        if (!line || line.length < 2) continue;
        let anyNear = near(line[0]) || near(line[line.length - 1]);
        for (let i = 1; !anyNear && i < line.length - 1; i += 3)
          anyNear = near(line[i]);
        if (!anyNear) continue;
        const pts = line.map((c) => {
          const mm = lngLatToMeters(c, origin);
          return [mm.x, mm.y] as [number, number];
        });
        if (!pts.some((p) => Math.abs(p[0]) < 700 && Math.abs(p[1]) < 700))
          continue;
        roads.push({ pts, width });
        budget -= pts.length;
        if (roads.length >= 260 || budget <= 0) break;
      }
      if (roads.length >= 260 || budget <= 0) break;
    }
    return roads;
  }

  /** legacy _bldStageAddRoads: flat ribbons on the ground, ONE merged fill
   *  geometry + ONE edge geometry, wizard blue #3D75F4 / #7EA8FF (v1099). */
  private buildRoadRibbons(st: StageState, roads: GhostRoad[]): void {
    if (!roads || !roads.length) return;
    const pos: number[] = [];
    const idx: number[] = [];
    const edge: number[] = [];
    const Y = 0.06; // just above the ground plane
    for (const rd of roads) {
      const pts = rd.pts;
      if (!pts || pts.length < 2) continue;
      const hw = Math.max(1.5, (rd.width || 6) / 2);
      for (let i = 0; i < pts.length - 1; i++) {
        const ax = pts[i][0] - st.cx,
          az = -(pts[i][1] - st.cy);
        const bx = pts[i + 1][0] - st.cx,
          bz = -(pts[i + 1][1] - st.cy);
        const dx = bx - ax,
          dz = bz - az;
        const L = Math.hypot(dx, dz);
        if (L < 0.05) continue;
        const px = (-dz / L) * hw,
          pz = (dx / L) * hw; // unit perpendicular × half-width
        const b0 = pos.length / 3;
        pos.push(
          ax + px,
          Y,
          az + pz,
          ax - px,
          Y,
          az - pz,
          bx + px,
          Y,
          bz + pz,
          bx - px,
          Y,
          bz - pz
        );
        idx.push(b0, b0 + 1, b0 + 2, b0 + 1, b0 + 3, b0 + 2);
        edge.push(
          ax + px,
          Y,
          az + pz,
          bx + px,
          Y,
          bz + pz,
          ax - px,
          Y,
          az - pz,
          bx - px,
          Y,
          bz - pz
        );
      }
    }
    if (!pos.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = new THREE.MeshBasicMaterial({
      color: 0x3d75f4,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = -1; // beneath buildings + slab
    st.scene.add(mesh);
    const eGeo = new THREE.BufferGeometry();
    eGeo.setAttribute('position', new THREE.Float32BufferAttribute(edge, 3));
    const eMat = new THREE.LineBasicMaterial({
      color: 0x7ea8ff,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
    });
    const eMesh = new THREE.LineSegments(eGeo, eMat);
    eMesh.renderOrder = -1;
    st.scene.add(eMesh);
  }

  // ── host element + dispose ─────────────────────────────────────────────────
  /** the stage canvas host — created once inside the map screen host. Only
   *  display/opacity are inline (the dissolve must work before the ported
   *  CSS lands); everything else styles via the .bld-3d-stage class. */
  private ensureEl(): HTMLElement {
    if (this.stageEl) return this.stageEl;
    const el = document.createElement('div');
    el.className = 'bld-stage-host bld-3d-stage';
    el.style.position = 'fixed';
    el.style.inset = '0';
    el.style.display = 'none';
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.32s ease'; // the 0.32s dissolve (v1089)
    const canvas = document.createElement('canvas');
    canvas.className = 'bld-stage-canvas';
    // the drawing buffer is window-sized × pixelRatio — without these the
    // canvas would display at buffer pixels (2× too big on retina)
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    el.appendChild(canvas);
    this.host.appendChild(el);
    this.stageEl = el;
    this.canvas = canvas;
    return el;
  }

  /** legacy _bldStageDispose — full scene/renderer teardown. */
  private disposeStage(): void {
    const t = this.st;
    if (!t) return;
    this.st = null;
    this.lastBuiltFloor = null; // 2b: a fresh open never reads a stale floor
    try {
      cancelAnimationFrame(t.raf);
    } catch {
      /* raf gone */
    }
    if (t.onResize) {
      try {
        window.removeEventListener('resize', t.onResize);
      } catch {
        /* listener gone */
      }
    }
    if (this.canvas) {
      this.canvas.onpointerdown = null;
      this.canvas.onpointermove = null;
      this.canvas.onpointerup = null;
      this.canvas.onpointercancel = null;
      this.canvas.onwheel = null;
    }
    try {
      t.scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const m = mesh.material as
          | THREE.Material
          | THREE.Material[]
          | undefined;
        if (m)
          (Array.isArray(m) ? m : [m]).forEach((x) => {
            try {
              x.dispose();
            } catch {
              /* disposed */
            }
          });
      });
    } catch {
      /* traverse best-effort */
    }
    try {
      t.renderer.dispose();
    } catch {
      /* context gone */
    }
  }
}
