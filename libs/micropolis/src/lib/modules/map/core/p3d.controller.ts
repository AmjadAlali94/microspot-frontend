// libs/micropolis/src/lib/modules/map/core/p3d.controller.ts
// TRUE-3D floor builder — faithful port of the legacy `p3d` block
// (dash-building3d.js 10225–12650). Shared by the plan-editor screen (3a/3b)
// AND the stage's «Look inside» overlay (gate-2 F2). Framework-free.
//
// Port status (checkpoint 3a, incremental):
//   [x] scene settings persistence (key VERBATIM `microspot_scene_settings`)
//   [x] renderer init (ACES 1.3 / PCFSoft / local clipping / sRGB)
//   [x] ground+map backdrop from FX values (v700/v701 recipe, no tone mapping)
//   [x] studio env (PMREM) + grain + floor gradient textures
//   [x] key-light placement + shadow camera sizing
//   [x] orbit view mode (Look-inside: drag orbit / RMB-or-Shift pan / wheel)
//   [ ] wall library (box/caps/glass/rails/doors) — next slice
//   [ ] staircase system + floor-cut booleans
//   [ ] room hatch / void pit / reveal-below clipping + floor labels
//   [ ] camera FOV visibility polygon + frustum cones
//   [ ] _p3dSignature/_p3dBuild/_p3dRender + ghost floors
//   [ ] plan-projection camera sync (`_p3dSyncCamera`) — 3b (editor overlay)
import * as THREE from 'three';
import { FxValues } from './fx-values';
import { buildBadgeImage } from './badge-assets';
import {
  DraftCam,
  P3dBuildInput,
  PlanEl,
  p3dBuildGroup,
  p3dSignature,
} from './p3d-build';

export const WALL_HEIGHT_M = 3; // legacy DEFAULT_FLOOR_HEIGHT_M companion

export interface SceneSettings {
  key: number;
  amb: number;
  wall: number;
  tex: number;
  az: number;
  shadow: number;
  wallColor: string;
  floorColor: string;
  frameColor: string;
  railColor: string;
  hatchW: number;
}

const SCENE_SETTINGS_KEY = 'microspot_scene_settings'; // VERBATIM legacy key

export const SCENE_DEFAULTS: SceneSettings = {
  key: 0.45,
  amb: 0.2,
  wall: 0.55,
  tex: 0.05,
  az: 135,
  shadow: 7,
  wallColor: '#C9C3B9',
  floorColor: '#8D8D8D', // legacy _floorColorHex default (dash-building3d 4902)
  frameColor: '#8A93A0',
  railColor: '#1a1a1a',
  hatchW: 0.05, // metres — legacy `_roomHatchWidth = 0.05` (slider shows ×100)
};

export function loadSceneSettings(): SceneSettings {
  const out = { ...SCENE_DEFAULTS };
  try {
    const s = JSON.parse(localStorage.getItem(SCENE_SETTINGS_KEY) || 'null');
    if (s && typeof s === 'object') {
      if (typeof s.key === 'number') out.key = s.key;
      if (typeof s.amb === 'number') out.amb = s.amb;
      if (typeof s.wall === 'number') out.wall = s.wall;
      if (typeof s.tex === 'number') out.tex = s.tex;
      if (typeof s.az === 'number') out.az = s.az;
      if (typeof s.shadow === 'number') out.shadow = s.shadow;
      if (typeof s.wallColor === 'string') out.wallColor = s.wallColor;
      if (typeof s.floorColor === 'string') out.floorColor = s.floorColor;
      if (typeof s.frameColor === 'string') out.frameColor = s.frameColor;
      if (typeof s.railColor === 'string') out.railColor = s.railColor;
      if (typeof s.hatchW === 'number') out.hatchW = s.hatchW;
    }
  } catch {
    /* defaults */
  }
  return out;
}

export function saveSceneSettings(s: SceneSettings): void {
  try {
    localStorage.setItem(
      SCENE_SETTINGS_KEY,
      JSON.stringify({
        key: s.key,
        amb: s.amb,
        wall: s.wall,
        tex: s.tex,
        az: s.az,
        shadow: s.shadow,
        wallColor: s.wallColor,
        floorColor: s.floorColor,
        frameColor: s.frameColor,
        railColor: s.railColor,
        hatchW: s.hatchW,
      })
    );
  } catch {
    /* storage unavailable */
  }
}

export class P3dController {
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.OrthographicCamera | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private group: THREE.Group | null = null;
  private keyLight: THREE.DirectionalLight | null = null;
  private ambient: THREE.AmbientLight | null = null;
  private groundMesh: THREE.Mesh | null = null;
  private groundMat: THREE.MeshLambertMaterial | null = null;

  // texture caches (legacy module caches)
  private grainCanvasCache: HTMLCanvasElement | null = null;
  private grainCanvasKey = -1;
  private grainTexCache: THREE.CanvasTexture | null = null;
  private grainTexKey = -1;
  private floorTex: THREE.CanvasTexture | null = null;
  private floorTexKey = '';

  // footprint cache for live light moves (legacy _p3dFootCx/Cy/Span)
  private footCx = 0;
  private footCy = 0;
  private footSpan = 20;

  scene_ = loadSceneSettings();
  private fx: () => FxValues;

  // orbit view state (Look-inside mode, v1097–v1099)
  private orbitTheta = Math.PI / 4;
  private orbitPhi = Math.PI / 3.2;
  private orbitDist = 40;
  private orbitTarget = new THREE.Vector3();
  private dragging: 'orbit' | 'pan' | null = null;
  private lastX = 0;
  private lastY = 0;
  private boundHandlers: Array<[string, (e: Event) => void]> = [];

  constructor(fx: () => FxValues) {
    this.fx = fx;
  }

  /** legacy _p3dInit — renderer/scene/lights; true when ready. */
  init(canvas: HTMLCanvasElement): boolean {
    if (this.renderer) return true;
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.localClippingEnabled = true; // v602: FOV frustum clipping
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.3;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.applyGroundMapBackdrop();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -10000, 40000);
    try {
      this.scene.environment = this.makeEnvTexture(this.renderer);
    } catch {
      /* env optional */
    }
    this.ambient = new THREE.AmbientLight(0xdee5f0, this.scene_.amb);
    this.scene.add(this.ambient);
    this.scene.add(new THREE.HemisphereLight(0xeef2f8, 0x3a4250, 0.7));
    const key = new THREE.DirectionalLight(0xfff6ec, this.scene_.key);
    key.position.set(0.3, 1.4, 0.38);
    key.castShadow = true;
    key.shadow.mapSize.set(4096, 4096);
    key.shadow.radius = this.scene_.shadow;
    key.shadow.bias = -0.00018;
    key.shadow.normalBias = 0.5;
    this.scene.add(key);
    this.scene.add(key.target);
    this.keyLight = key;
    const fill = new THREE.DirectionalLight(0xcbdcff, 0.26);
    fill.position.set(0.42, 0.9, 0.45);
    this.scene.add(fill);
    const fillL = new THREE.DirectionalLight(0xbfd2f0, 0.24);
    fillL.position.set(-1.0, 0.5, 0.2);
    this.scene.add(fillL);
    const fillB = new THREE.DirectionalLight(0xc7d6f2, 0.2);
    fillB.position.set(0.2, 0.45, -1.0);
    this.scene.add(fillB);
    return true;
  }

  /** v700/v701 recipe: MAP colour as untoned clear colour, GROUND as an
   *  infinite untoned Lambert plane — reads the SAME FX values as the stage. */
  applyGroundMapBackdrop(): void {
    if (!this.scene || !this.renderer) return;
    const v = this.fx();
    // FX sliders store sat/lightness as 0–100 ints (stage convention)
    const mapCol = new THREE.Color().setHSL(
      v.maphue / 360,
      v.mapsat / 100,
      v.mapl / 100
    );
    const groundCol = new THREE.Color().setHSL(
      v.groundhue / 360,
      v.groundsat / 100,
      v.groundl / 100
    );
    this.scene.background = null;
    this.scene.fog = null; // ortho close-up → no horizon fog
    this.renderer.setClearColor(mapCol, 1);
    if (!this.groundMesh) {
      const g = new THREE.PlaneGeometry(8000, 8000);
      g.rotateX(-Math.PI / 2);
      this.groundMat = new THREE.MeshLambertMaterial({
        color: groundCol,
        side: THREE.DoubleSide,
        fog: false,
      });
      this.groundMat.toneMapped = false; // match the untoned 3D view
      this.groundMesh = new THREE.Mesh(g, this.groundMat);
      this.groundMesh.position.y = -0.26;
      this.groundMesh.renderOrder = -1;
      this.groundMesh.receiveShadow = true;
      this.scene.add(this.groundMesh);
    } else if (this.groundMat) {
      this.groundMat.color.copy(groundCol);
    }
  }

  /** legacy _p3dMakeEnvTexture — neutral studio equirect through PMREM. */
  private makeEnvTexture(renderer: THREE.WebGLRenderer): THREE.Texture {
    const w = 8,
      h = 256;
    const data = new Uint8Array(w * h * 4);
    const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
    const sky = [205, 215, 228],
      hor = [240, 242, 246],
      gnd = [178, 186, 200];
    for (let y = 0; y < h; y++) {
      const t = y / (h - 1);
      let r: number, g: number, b: number;
      if (t < 0.55) {
        const k = t / 0.55;
        r = lerp(sky[0], hor[0], k);
        g = lerp(sky[1], hor[1], k);
        b = lerp(sky[2], hor[2], k);
      } else {
        const k = (t - 0.55) / 0.45;
        r = lerp(hor[0], gnd[0], k);
        g = lerp(hor[1], gnd[1], k);
        b = lerp(hor[2], gnd[2], k);
      }
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        data[i] = r;
        data[i + 1] = g;
        data[i + 2] = b;
        data[i + 3] = 255;
      }
    }
    const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const rt = pmrem.fromEquirectangular(tex);
    tex.dispose();
    pmrem.dispose();
    return rt.texture;
  }

  /** legacy _p3dGrainCanvas — cached speckle canvas per intensity. */
  private grainCanvas(intensity: number): HTMLCanvasElement {
    const ikey = Math.round(intensity * 100);
    if (this.grainCanvasKey === ikey && this.grainCanvasCache)
      return this.grainCanvasCache;
    const s = 512,
      amp = 26 * intensity;
    const cv = document.createElement('canvas');
    cv.width = s;
    cv.height = s;
    const g = cv.getContext('2d')!;
    const img = g.createImageData(s, s);
    for (let i = 0; i < s * s; i++) {
      const v = 252 - Math.random() * amp;
      const c = Math.max(0, Math.min(255, v));
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = c;
      img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    this.grainCanvasCache = cv;
    this.grainCanvasKey = ikey;
    return cv;
  }

  /** legacy _p3dGrainTex — tiled wall grain texture. */
  grainTex(intensity: number): THREE.CanvasTexture {
    const ikey = Math.round(intensity * 100);
    if (this.grainTexKey === ikey && this.grainTexCache)
      return this.grainTexCache;
    if (this.grainTexCache) this.grainTexCache.dispose();
    const tex = new THREE.CanvasTexture(this.grainCanvas(intensity));
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 2);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.grainTexCache = tex;
    this.grainTexKey = ikey;
    return tex;
  }

  /** legacy _p3dFloorTexture — radial gradient + grain, cached by key. */
  floorTexture(baseHex: string, ox: number, oy: number): THREE.CanvasTexture {
    const key =
      baseHex +
      '|' +
      ox.toFixed(3) +
      '|' +
      oy.toFixed(3) +
      '|' +
      Math.round(this.scene_.tex * 100);
    if (this.floorTexKey === key && this.floorTex) return this.floorTex;
    if (this.floorTex) this.floorTex.dispose();
    const cl = (v: number) => Math.min(1, Math.max(0, v));
    const base = new THREE.Color(baseHex);
    const shift = (f: number) =>
      '#' +
      new THREE.Color(
        cl(base.r + f),
        cl(base.g + f),
        cl(base.b + f)
      ).getHexString();
    const cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 512;
    const g = cv.getContext('2d')!;
    g.fillStyle = shift(-0.05);
    g.fillRect(0, 0, 512, 512);
    const cxp = ox * 512,
      cyp = oy * 512;
    let R = 0;
    for (const c of [
      [0, 0],
      [512, 0],
      [0, 512],
      [512, 512],
    ])
      R = Math.max(R, Math.hypot(c[0] - cxp, c[1] - cyp));
    const grad = g.createRadialGradient(
      cxp,
      cyp,
      Math.min(40, R * 0.08),
      cxp,
      cyp,
      R
    );
    grad.addColorStop(0, shift(0.07));
    grad.addColorStop(0.55, '#' + base.getHexString());
    grad.addColorStop(1, shift(-0.06));
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 512);
    if (this.scene_.tex > 0.001) {
      g.globalCompositeOperation = 'multiply';
      g.globalAlpha = 0.55;
      g.drawImage(this.grainCanvas(this.scene_.tex), 0, 0, 512, 512);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.floorTex = tex;
    this.floorTexKey = key;
    return tex;
  }

  /** Legacy _loadSceneSettings tail («apply to live lights if they already
   *  exist») — light intensities/shadow radius are otherwise only read at
   *  init(). Called after re-assigning `scene_` (e.g. the 2.5D editor's
   *  Scene panel changed the persisted settings and the viewer re-applies
   *  on edit-mode exit). */
  applySceneLights(): void {
    if (this.ambient) this.ambient.intensity = this.scene_.amb;
    if (this.keyLight) {
      this.keyLight.intensity = this.scene_.key;
      this.keyLight.shadow.radius = this.scene_.shadow;
    }
  }

  /** legacy _p3dPlaceKeyLight — azimuth around the footprint + shadow cam fit. */
  placeKeyLight(): void {
    if (!this.keyLight) return;
    const cx = this.footCx,
      cy = this.footCy,
      span = this.footSpan;
    const az = (this.scene_.az * Math.PI) / 180;
    const dist = span * 1.4 + 40;
    const horiz = dist * 0.5;
    this.keyLight.target.position.set(cx, 0, -cy);
    this.keyLight.target.updateMatrixWorld();
    this.keyLight.position.set(
      cx + Math.cos(az) * horiz,
      dist * 1.05,
      -cy - Math.sin(az) * horiz
    );
    const half = span * 0.85 + WALL_HEIGHT_M * 2 + 12;
    const sc = this.keyLight.shadow.camera as THREE.OrthographicCamera;
    sc.left = -half;
    sc.right = half;
    sc.top = half;
    sc.bottom = -half;
    sc.near = 0.5;
    sc.far = dist * 2 + span * 2 + 80;
    sc.updateProjectionMatrix();
  }

  private orbitFramed = false;

  setFootprint(cx: number, cy: number, span: number): void {
    this.footCx = cx;
    this.footCy = cy;
    this.footSpan = span;
    // frame the orbit only ONCE — rebuilds (floor switches, the async badge
    // texture rebuild) must never yank the user's pose (legacy _fvRebuild)
    if (!this.orbitFramed) {
      this.orbitTarget.set(cx, WALL_HEIGHT_M / 2, -cy);
      this.orbitDist = Math.max(24, span * 1.35);
      this.orbitFramed = true;
    }
    this.placeKeyLight();
  }

  // ── orbit view (Look-inside mode, v1097 controls) ──────────────────────────
  attachOrbit(): void {
    const cv = this.canvas;
    if (!cv || this.boundHandlers.length) return;
    const down = (ev: Event) => {
      const e = ev as MouseEvent;
      this.dragging = e.button === 2 || e.shiftKey ? 'pan' : 'orbit';
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    };
    const move = (ev: Event) => {
      const e = ev as MouseEvent;
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      if (this.dragging === 'orbit') {
        // legacy v1097 sensitivities (theta 0.006 / phi 0.004) — the phi
        // clamp is the legacy [0.06, 1.35]-from-vertical converted to our
        // from-horizon convention
        this.orbitTheta += dx * 0.006;
        this.orbitPhi = Math.max(
          Math.PI / 2 - 1.35,
          Math.min(Math.PI / 2 - 0.06, this.orbitPhi + dy * 0.004)
        );
      } else {
        // pan on the camera's SCREEN axes (legacy: matrix columns 0/1);
        // ortho px = 2·vs/screenH metres
        const H = cv.clientHeight || 1;
        const k = (2 * this.orbitDist) / H;
        const cam = this.camera!;
        cam.updateMatrix();
        const right = new THREE.Vector3().setFromMatrixColumn(cam.matrix, 0);
        const upv = new THREE.Vector3().setFromMatrixColumn(cam.matrix, 1);
        this.orbitTarget.addScaledVector(right, -dx * k);
        this.orbitTarget.addScaledVector(upv, dy * k);
      }
      this.syncOrbitCamera();
      this.render();
    };
    const up = () => (this.dragging = null);
    const wheel = (ev: Event) => {
      const e = ev as WheelEvent;
      e.preventDefault();
      // legacy v1097 wheel: continuous factor, floor 4, per-event ×6 cap
      this.orbitDist = Math.min(
        this.orbitDist * 6,
        Math.max(4, this.orbitDist * (1 + e.deltaY * 0.0012))
      );
      this.syncOrbitCamera();
      this.render();
    };
    const ctx = (ev: Event) => ev.preventDefault();
    cv.addEventListener('mousedown', down);
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
    cv.addEventListener('wheel', wheel, { passive: false });
    cv.addEventListener('contextmenu', ctx);
    this.boundHandlers = [
      ['mousedown', down],
      ['wheel', wheel],
      ['contextmenu', ctx],
    ];
    // document-level pair released in dispose()
    this.docHandlers = [
      ['mousemove', move],
      ['mouseup', up],
    ];
  }
  private docHandlers: Array<[string, (e: Event) => void]> = [];

  syncOrbitCamera(): void {
    const cam = this.camera;
    const cv = this.canvas;
    if (!cam || !cv) return;
    const W = cv.clientWidth || 1;
    const H = cv.clientHeight || 1;
    const vs = this.orbitDist; // ortho half-height in metres
    cam.left = (-vs * W) / H;
    cam.right = (vs * W) / H;
    cam.top = vs;
    cam.bottom = -vs;
    const t = this.orbitTarget;
    cam.up.set(0, 1, 0);
    cam.position.set(
      t.x + Math.cos(this.orbitTheta) * Math.cos(this.orbitPhi) * 600,
      t.y + Math.sin(this.orbitPhi) * 600,
      t.z + Math.sin(this.orbitTheta) * Math.cos(this.orbitPhi) * 600
    );
    cam.lookAt(t);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
  }

  /** legacy _bldFloorViewOpen framing: ortho view-size fitted to the BUILT
   *  group bbox (×0.62), target at y 1.1, pose theta 0.6 / phi 0.52-from-
   *  vertical (converted to our conventions). Call once after the first
   *  build — floor switches keep the user's pose (legacy _fvRebuild). */
  fitOrbitToGroup(): void {
    const g = this.group,
      cv = this.canvas;
    if (!g || !cv) return;
    const bb = new THREE.Box3();
    try {
      bb.setFromObject(g);
    } catch {
      return;
    }
    if (!isFinite(bb.min.x) || !isFinite(bb.max.x)) return;
    const cx = (bb.min.x + bb.max.x) / 2;
    const cz = (bb.min.z + bb.max.z) / 2;
    const spanX = Math.max(10, bb.max.x - bb.min.x);
    const spanZ = Math.max(10, bb.max.z - bb.min.z);
    const aspect = (cv.clientWidth || 1) / (cv.clientHeight || 1);
    this.orbitTarget.set(cx, 1.1, cz);
    this.orbitDist = Math.max(spanZ, spanX / aspect) * 0.62;
    this.orbitTheta = Math.PI / 2 - 0.6;
    this.orbitPhi = Math.PI / 2 - 0.52;
    this.orbitFramed = true;
    this.syncOrbitCamera();
  }

  /** snapshot/restore the orbit pose across rebuilds (setFootprint inside
   *  build() re-centres the target — legacy floor switches keep the pose). */
  orbitPose(): { theta: number; phi: number; dist: number; target: number[] } {
    return {
      theta: this.orbitTheta,
      phi: this.orbitPhi,
      dist: this.orbitDist,
      target: this.orbitTarget.toArray(),
    };
  }
  setOrbitPose(p: {
    theta: number;
    phi: number;
    dist: number;
    target: number[];
  }): void {
    this.orbitTheta = p.theta;
    this.orbitPhi = p.phi;
    this.orbitDist = p.dist;
    this.orbitTarget.fromArray(p.target);
    this.syncOrbitCamera();
  }

  resize(): void {
    const cv = this.canvas;
    if (!cv || !this.renderer) return;
    const w = cv.clientWidth,
      h = cv.clientHeight;
    if (w && h) this.renderer.setSize(w, h, false);
    this.syncOrbitCamera();
  }

  render(): void {
    if (this.renderer && this.scene && this.camera)
      this.renderer.render(this.scene, this.camera);
  }

  // ── build wiring (legacy _p3dBuild signature cache + badge textures) ──────
  private buildSig = '';
  private badgeTexNorm: THREE.Texture | null = null;
  private badgeTexSel: THREE.Texture | null = null;
  private badgeLoading = false;
  private lastBuild: {
    floor: number;
    input: Omit<P3dBuildInput, 'badgeTexNorm' | 'badgeTexSel'>;
  } | null = null;

  private ensureBadgeTextures(): void {
    if ((this.badgeTexNorm && this.badgeTexSel) || this.badgeLoading) return;
    this.badgeLoading = true;
    void Promise.all([
      buildBadgeImage('#2563EB'),
      buildBadgeImage('#FFD60A'),
    ]).then(([b, g2]) => {
      if (!this.scene) return; // disposed while the badges were loading
      if (b) {
        this.badgeTexNorm = new THREE.Texture(b);
        this.badgeTexNorm.needsUpdate = true;
      }
      if (g2) {
        this.badgeTexSel = new THREE.Texture(g2);
        this.badgeTexSel.needsUpdate = true;
      }
      // rebuild the last group with the badges once they land
      if (this.lastBuild) {
        this.buildSig = '';
        this.build(this.lastBuild.floor, this.lastBuild.input, true);
        this.render();
      }
    });
  }

  /** legacy _p3dBuild: signature-cached rebuild of the whole floor group. */
  build(
    floor: number,
    input: Omit<P3dBuildInput, 'badgeTexNorm' | 'badgeTexSel'>,
    force = false
  ): void {
    if (!this.scene) return;
    this.ensureBadgeTextures();
    this.lastBuild = { floor, input };
    const sig = p3dSignature(
      input.els as PlanEl[],
      floor,
      input.selectedIdx,
      input.draft as DraftCam | null | undefined
    );
    if (!force && sig === this.buildSig && this.group) return;
    this.buildSig = sig;
    const group = p3dBuildGroup(
      {
        ...input,
        badgeTexNorm: this.badgeTexNorm,
        badgeTexSel: this.badgeTexSel,
      },
      {
        scene_: this.scene_,
        grainTex: (i) => this.grainTex(i),
        floorTexture: (hex, ox, oy) => this.floorTexture(hex, ox, oy),
        setFootprint: (cx, cy, span) => this.setFootprint(cx, cy, span),
      }
    );
    this.setGroup(group);
    group.updateMatrixWorld(true); // v1092 lesson: raycastable immediately
  }

  get sceneRef(): THREE.Scene | null {
    return this.scene;
  }
  get groupRef(): THREE.Group | null {
    return this.group;
  }
  setGroup(g: THREE.Group | null): void {
    if (this.group && this.scene) {
      // legacy disposeGroup (dash-building3d 1301): free the replaced
      // group's GL buffers — geometry + materials only (texture maps may be
      // the shared grain/floor/badge/label caches; Material.dispose() does
      // not touch them). Without this every rebuild leaks the whole group.
      this.group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const m = mesh.material as
          | THREE.Material
          | THREE.Material[]
          | undefined;
        if (m) (Array.isArray(m) ? m : [m]).forEach((x) => x.dispose());
      });
      this.scene.remove(this.group);
    }
    this.group = g;
    if (g && this.scene) this.scene.add(g);
  }

  dispose(): void {
    const cv = this.canvas;
    for (const [ev, fn] of this.boundHandlers) cv?.removeEventListener(ev, fn);
    for (const [ev, fn] of this.docHandlers)
      document.removeEventListener(ev, fn);
    this.boundHandlers = [];
    this.docHandlers = [];
    // legacy close teardown (dash-building3d 2421–2432): traverse-dispose
    // every geometry/material (+ maps) and the env texture — without this,
    // each overlay open/close cycle piles up GPU allocations
    if (this.scene) {
      this.scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const m = mesh.material as
          | THREE.Material
          | THREE.Material[]
          | undefined;
        if (m)
          (Array.isArray(m) ? m : [m]).forEach((x) => {
            const map = (x as THREE.MeshBasicMaterial).map;
            if (map) map.dispose();
            x.dispose();
          });
      });
      this.scene.environment?.dispose();
    }
    this.setGroup(null);
    this.grainTexCache?.dispose();
    this.floorTex?.dispose();
    this.badgeTexNorm?.dispose();
    this.badgeTexSel?.dispose();
    this.badgeTexNorm = null;
    this.badgeTexSel = null;
    this.lastBuild = null;
    this.renderer?.forceContextLoss();
    this.renderer?.dispose();
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.canvas = null;
  }
}
