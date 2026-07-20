// In-dashboard 3D building viewer — 1:1 layout replica of the legacy
// bld3d-view (Amjad: "I want it exactly the same — don't invent a layout;
// go review the old version and continue"). Region tree copied from microspot-v976 pages/map.html
// §bld3d-view: no header of its own — the fixed dashboard topbar stays above
// with the «Buildings › name» breadcrumb (Amjad 2026-07-18) → canvas wrap (veil,
// floor badge, floating info panel with stat pills + floors stack/slider,
// bottom controls pill with Edit plan) → plan overlay covering the body
// (own 44px head + floor slider + floor blocks + P3D canvas).
//
// Mass source like legacy openDashBuilding3D: REAL footprint from the map
// tiles first (backdrop flyTo → idle → queryBuildingFeaturesAt), then the
// stored DB model (fetchBuildingModel), then the 18 m placeholder square.
import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  Injector,
  Input,
  OnDestroy,
  Output,
  ViewChild,
  ViewEncapsulation,
} from '@angular/core';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BaseComponent } from '../../../../base/base.component';
import { DashRecord } from '../../services/dash-data.service';
import { DashBackdropService } from '../../services/dash-backdrop.service';
import { DashShellService } from '../../services/dash-shell.service';
import { CameraStoreService } from '../../../shared-module/services/camera-store.service';
import { fetchBuildingModel } from '../../../shared-module/services/building-model.api';
import {
  BuildingModel,
  BuildingPart,
} from '../../../map/core/models/building.model';
import {
  computeFloorCount,
  featuresCentroid,
  featuresToLocalPolygons,
  ghostSurroundings,
  lngLatToMeters,
  mergePartsByHeight,
  queryBuildingFeaturesAt,
} from '../../../map/core/building-query';
import { P3dController } from '../../../map/core/p3d.controller';
import {
  FX_DEFAULTS,
  FX_STORE_KEY,
  FxKey,
  FxValues,
  resolveFxValues,
} from '../../../map/core/fx-values';
import { PlanEl } from '../../../map/core/p3d-build';
import {
  assembleFloorInput,
  hiddenGhostFloors,
} from '../../../map/core/floor-build-input';

// legacy rise timings (dash-building3d.js 714-717)
const ANIM_BODY_DURATION_MS = 500;
const ANIM_SURR_DURATION_MS = 400;
const ANIM_SURR_STAGGER_MS = 8;
const ANIM_SURR_FIRST_DELAY_MS = 100;
// legacy surroundings burial (buildSurroundingMeshes) — sinks the bottom
// bevel below the ground so it can't z-fight the ground plane
const SURR_BURY = 5.0;

interface FloorRow {
  f: number;
  num: string;
  name: string;
  cams: number;
}

@Component({
  selector: 'lib-dash-building3d',
  standalone: false,
  templateUrl: './dash-building3d.component.html',
  styleUrls: ['./dash-building3d.component.scss'],
  encapsulation: ViewEncapsulation.Emulated,
})
export class DashBuilding3dComponent
  extends BaseComponent
  implements AfterViewInit, OnDestroy
{
  /** the buildings table row (required — mounted via *ngIf). */
  @Input() rec!: DashRecord;
  @Output() closed = new EventEmitter<void>();

  @ViewChild('stageCv', { static: true })
  stageCvRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('fvCv') fvCvRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('overlay', { static: true })
  overlayRef!: ElementRef<HTMLDivElement>;
  /** original parent — the overlay is PORTALED into the shell's .dash-view
   *  (the table host passes clicks through to the map and its stacking
   *  context sits under the sidebar — same trap/lesson as ui-float.directive;
   *  .dash-view keeps us UNDER the fixed topbar and its menus, z 10 > ours). */
  private overlayHome: HTMLElement | null = null;

  floor = 1;
  floorCount = 1;
  maxH = 30;
  /** the record's height — legacy shows it in the subtitle/pill even when
   *  the tile mass is shorter (openDashBuilding3D uses b.height). */
  dispH = 30;
  modelReady = false;
  autoRotate = true;

  // ── EFFECTS (FX) panel — legacy #bld3d-fx-panel live style controls ──
  fxOpen = false;
  /** live FX values (legacy FX_DEFAULTS + the saved v699 blob). */
  fx: FxValues = resolveFxValues();
  /** the sliders that rebuild geometry (roundness / bevel / min-height) — the
   *  rest mutate live materials/lights directly (legacy scheduleRebuild). */
  private static readonly FX_GEOMETRY_KEYS = new Set<FxKey>([
    'round',
    'bevel',
    'slabbevel',
    'surrround',
    'surrbevel',
    'surrh',
  ]);
  /** legacy #bld3d-fx-panel rows, VERBATIM order/ranges (map.html 481–609) —
   *  labels hardcoded English like the sibling dev tuner (dash-theme-tuner);
   *  the BUILDING group is the header-less first block. */
  readonly fxRows: Array<{
    k?: FxKey;
    label?: string;
    min?: number;
    max?: number;
    step?: number;
    unit?: string;
    section?: string;
    sep?: boolean;
  }> = [
    { k: 'hue', label: 'Hue', min: 0, max: 360, unit: '°' },
    { k: 'sat', label: 'Saturation', min: 0, max: 100, unit: '%' },
    { k: 'body', label: 'Body opacity', min: 0, max: 100, unit: '%' },
    { k: 'rim', label: 'Rim glow', min: 0, max: 200, unit: '%' },
    { k: 'overhead', label: 'Overhead light', min: 0, max: 200, unit: '%' },
    { k: 'edge', label: 'Edges', min: 0, max: 100, unit: '%' },
    { k: 'round', label: 'Roundness', min: 0, max: 100, unit: '%' },
    { k: 'bevel', label: 'Top bevel', min: 0, max: 100, unit: '%' },
    {
      k: 'fog',
      label: 'Fog distance',
      min: 400,
      max: 6000,
      step: 100,
      unit: 'm',
    },
    { sep: true },
    { section: 'FLOOR SLAB' },
    { k: 'slabhue', label: 'Hue', min: 0, max: 360, unit: '°' },
    { k: 'slabsat', label: 'Saturation', min: 0, max: 100, unit: '%' },
    { k: 'slabl', label: 'Lightness', min: 0, max: 100, unit: '%' },
    { k: 'slabglow', label: 'Glow', min: 0, max: 200, unit: '%' },
    { k: 'slabedge', label: 'Edges', min: 0, max: 100, unit: '%' },
    { k: 'slabbevel', label: 'Top bevel', min: 0, max: 100, unit: '%' },
    { section: 'SURROUNDINGS' },
    { k: 'surrhue', label: 'Hue', min: 0, max: 360, unit: '°' },
    { k: 'surrsat', label: 'Saturation', min: 0, max: 100, unit: '%' },
    { k: 'surr', label: 'Visibility', min: 0, max: 100, unit: '%' },
    { k: 'surrl', label: 'Shade', min: 0, max: 85, unit: '%' },
    { k: 'surredge', label: 'Edges', min: 0, max: 100, unit: '%' },
    { k: 'surrround', label: 'Roundness', min: 0, max: 100, unit: '%' },
    { k: 'surrbevel', label: 'Top bevel', min: 0, max: 100, unit: '%' },
    { k: 'surrh', label: 'Min height', min: 0, max: 30, step: 1, unit: 'm' },
    { section: 'GROUND' },
    { k: 'groundhue', label: 'Hue', min: 0, max: 360, unit: '°' },
    { k: 'groundsat', label: 'Saturation', min: 0, max: 100, unit: '%' },
    { k: 'groundl', label: 'Lightness', min: 0, max: 100, unit: '%' },
    { section: 'MAP' },
    { k: 'maphue', label: 'Hue', min: 0, max: 360, unit: '°' },
    { k: 'mapsat', label: 'Saturation', min: 0, max: 100, unit: '%' },
    { k: 'mapl', label: 'Lightness', min: 0, max: 100, unit: '%' },
  ];
  private fxT: ReturnType<typeof setTimeout> | null = null;

  // stat pills (legacy updateStatCards: height/floors/footprint/facilities)
  areaM2 = 0;
  facilitiesCount = 0;
  camsTotal = 0;
  floorRows: FloorRow[] = [];

  // ── floor-plan overlay state (legacy plan overlay) ──
  floorViewOpen = false;
  fvFloor = 1;
  fvGhosts = true;

  private model: BuildingModel | null = null;
  private parts: BuildingPart[] = [];
  private surrParts: BuildingPart[] = [];

  // stage three state
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private controls: OrbitControls | null = null;
  private bGroup: THREE.Group | null = null; // mass + slab (rise-animated)
  // body meshes live in their own group so an FX geometry rebuild
  // (roundness/bevel) can swap them without touching the slab group
  private massGroup: THREE.Group | null = null;
  private slabGroup: THREE.Group | null = null;
  private surrGroup: THREE.Group | null = null; // ghost neighbourhood
  // ── live FX material/light handles (mutated by the EFFECTS sliders) ──
  private bodyMat: THREE.MeshLambertMaterial | null = null;
  private bodyEdgeMat: THREE.LineBasicMaterial | null = null;
  private slabMat: THREE.MeshBasicMaterial | null = null;
  private slabEdgeMat: THREE.LineBasicMaterial | null = null;
  private slabPointLight: THREE.PointLight | null = null;
  private surrBodyMat: THREE.MeshLambertMaterial | null = null;
  private surrEdgeMat: THREE.LineBasicMaterial | null = null;
  private groundMat: THREE.MeshLambertMaterial | null = null;
  private rimLight: THREE.DirectionalLight | null = null;
  private overheadLight: THREE.DirectionalLight | null = null;
  private raf = 0;
  private riseStart: number | null = null;
  private riseMaxEnd = ANIM_BODY_DURATION_MS;
  /** the staged rise has finished once — an FX geometry rebuild AFTER this
   *  must NOT re-collapse the surroundings to scale 0 (they'd never re-rise
   *  because the rise loop has stopped). */
  private riseDone = false;
  private alive = true;

  // floor view three state (the shared editor pipeline)
  private p3d: P3dController | null = null;
  private fvBuilt = false;

  private cameraStore: CameraStoreService;
  private backdrop: DashBackdropService;
  private dashShell: DashShellService;

  private onResize = () => {
    this.resizeStage();
    if (this.p3d) {
      this.p3d.resize();
      this.p3d.render();
    }
  };

  constructor(injector: Injector) {
    super(injector);
    this.cameraStore = injector.get(CameraStoreService);
    this.backdrop = injector.get(DashBackdropService);
    this.dashShell = injector.get(DashShellService);
  }

  get gId(): string {
    return String(this.rec.id);
  }

  get title(): string {
    if (this.rec.name) return this.rec.name;
    return (
      this.translateService.instant('DASHBOARD.B3D_TITLE_FALLBACK') as string
    ).replace('{{n}}', this.gId);
  }

  /** legacy setFloor: floor 1 = G, else the floor number itself. */
  floorNum(f: number): string {
    return f === 1 ? 'G' : String(f);
  }

  /** legacy setFloor label: floor 1 = Ground, else Floor. */
  floorLbl(f: number): string {
    return f === 1
      ? this.getWordTranslate('DASHBOARD.B3D_GROUND')
      : this.getWordTranslate('DASHBOARD.B3D_FLOOR');
  }

  /** legacy _renderFloorsPill name: Ground / Floor f. */
  floorName(f: number): string {
    if (f === 1) return this.getWordTranslate('DASHBOARD.B3D_GROUND');
    return this.getWordTranslate('DASHBOARD.B3D_FLOOR') + ' ' + f;
  }

  get planTitle(): { pre: string; post: string } {
    const t = this.getWordTranslate('DASHBOARD.B3D_PLAN_TITLE');
    const i = t.indexOf('{{n}}');
    if (i < 0) return { pre: t, post: '' };
    return { pre: t.slice(0, i), post: t.slice(i + 5) };
  }

  /** floors sub-head, legacy v674: `F floors · C cams`. */
  get floorsSub(): string {
    return (
      this.floorCount +
      ' ' +
      this.getWordTranslate('DASHBOARD.B3D_FLOORS') +
      ' · ' +
      this.camsTotal +
      ' ' +
      this.getWordTranslate('DASHBOARD.B3D_CAMS')
    );
  }

  ngAfterViewInit(): void {
    const overlay = this.overlayRef.nativeElement;
    this.overlayHome = overlay.parentElement;
    // portal into the shell chrome so the FIXED topbar (and its dropdowns)
    // stays above the viewer; <body> fallback goes back to fullscreen
    const host = document.querySelector('.dash-screen .dash-view');
    if (host) host.appendChild(overlay);
    else {
      overlay.classList.add('bld3d-detached');
      document.body.appendChild(overlay);
    }
    // announce «Buildings › name» in the fixed topbar breadcrumb
    this.dashShell.crumb.set({ label: this.title, close: () => this.close() });
    this.ngZone.runOutsideAngular(() => this.initStage());
    void this.loadModel();
    // plans may still be pulling (engine/DB mirror) — refresh the stats +
    // rebuild the open floor view when they land
    void this.cameraStore.boot();
    this.subscription = this.cameraStore.changed$.subscribe(() => {
      this.updateStatCards();
      if (this.floorViewOpen)
        this.ngZone.runOutsideAngular(() => this.fvRebuild());
      this.cdRef.detectChanges();
    });
    window.addEventListener('resize', this.onResize);
  }

  // ── model source — legacy order: map tiles → DB model → placeholder ──────
  private async loadModel(): Promise<void> {
    const rec = this.rec;
    let parts: BuildingPart[] = [];
    let origin = { lng: rec.lng, lat: rec.lat };

    // 1) REAL footprint from the backdrop map tiles (legacy
    //    openDashBuilding3D → _queryBuildingFeaturesAt flow).
    try {
      const map = this.backdrop.mapInstance;
      if (map) {
        this.backdrop.flyTo(rec.lng, rec.lat, 16.5);
        // wait one 'idle' with a hard cap (legacy 600ms-fallback pattern —
        // a throttled hidden-tab map must never strand the loading veil)
        await new Promise<void>((r) => {
          let done = false;
          const fin = () => {
            if (done) return;
            done = true;
            r();
          };
          map.once('idle', fin);
          setTimeout(fin, 4000);
        });
        if (!this.alive) return;
        const feats = await queryBuildingFeaturesAt(map, rec.lng, rec.lat);
        if (!this.alive) return;
        if (feats?.length) {
          origin = featuresCentroid(feats) || origin;
          parts = mergePartsByHeight(featuresToLocalPolygons(feats, origin));
          // legacy: ghost surroundings from the same query pass
          this.surrParts = ghostSurroundings(map, origin, parts);
        }
      }
    } catch (e) {
      console.warn('[dash-b3d] tile footprint query failed:', e);
    }

    // 2) stored DB model (previous primary path — now legacy fallback 1)
    if (!parts.length) {
      const doc = await fetchBuildingModel(rec.id);
      if (!this.alive) return;
      if (doc?.geometry?.features?.length) {
        const feats = doc.geometry.features;
        origin = featuresCentroid(feats) || origin;
        const local: BuildingPart[] = [];
        for (const f of feats) {
          const p = (f.properties || {}) as {
            topHeight?: number;
            baseHeight?: number;
          };
          const height = p.topHeight ?? doc.topHeight ?? rec.maxH ?? 30;
          const minHeight = p.baseHeight ?? doc.baseHeight ?? 0;
          const g = f.geometry;
          const outers =
            g.type === 'Polygon'
              ? [g.coordinates[0]]
              : g.type === 'MultiPolygon'
              ? g.coordinates.map((poly) => poly[0])
              : [];
          for (const outer of outers) {
            if (!outer || outer.length < 3) continue;
            const ring = outer.map((c) => {
              const m = lngLatToMeters(c as number[], origin);
              return [m.x, m.y] as [number, number];
            });
            local.push({ ring, minHeight, height });
          }
        }
        parts = mergePartsByHeight(local);
      }
    }

    // 3) never modelled: the 18 m legacy placeholder square
    if (!parts.length) {
      parts = [
        {
          ring: [
            [-9, -9],
            [9, -9],
            [9, 9],
            [-9, 9],
          ],
          minHeight: 0,
          height: rec.maxH || 30,
        },
      ];
    }
    this.parts = parts;
    // legacy split: the RECORD height drives the numbers (subtitle, pill,
    // floor count — openDashBuilding3D uses b.height before features load);
    // the TILE part heights drive the mass and the slab bands.
    this.maxH = Math.max(...parts.map((p) => p.height || 0), 1);
    this.dispH = rec.maxH && rec.maxH > 0 ? rec.maxH : this.maxH;
    this.floorCount =
      rec.floors != null && rec.floors >= 1
        ? rec.floors
        : computeFloorCount(this.dispH);
    if (this.floor > this.floorCount) this.floor = this.floorCount;
    this.model = {
      gId: this.gId,
      name: rec.name || '',
      polys: parts,
      maxH: this.maxH,
      floorCount: this.floorCount,
      origin,
    };
    this.modelReady = true;
    this.updateStatCards();
    this.ngZone.runOutsideAngular(() => {
      this.buildMass();
      this.buildSlab();
      this.buildSurroundings();
      // legacy _reapplyAllFx: fresh materials read the live slider values
      // (idempotent — the builders already colour from fx, this keeps the
      // direct-mutate and rebuild paths in lock-step)
      this.applyLiveFx();
      this.frameCamera();
      this.startRise();
    });
    this.cdRef.detectChanges();
  }

  // ── stats (legacy updateStatCards + _updateFacilityTotal) ────────────────
  private updateStatCards(): void {
    let area = 0;
    for (const p of this.parts) area += this.polygonArea(p.ring);
    this.areaM2 = Math.round(area);
    const cams = this.cameraStore
      .list()
      .filter((c) => String(c.gId) === this.gId);
    this.camsTotal = cams.length;
    // facilities: distinct room facility names across every floor plan
    const plans = this.cameraStore.getHomePlans(this.gId);
    const facs = new Set<string>();
    for (const fk of Object.keys(plans)) {
      for (const el of (plans[fk] as PlanEl[]) || []) {
        if (el.type === 'room')
          facs.add((el as { facility?: string }).facility || '(Unassigned)');
      }
    }
    this.facilitiesCount = facs.size;
    // floor stack — top-down, highest floor first (legacy cross-section)
    const rows: FloorRow[] = [];
    for (let f = this.floorCount; f >= 1; f--) {
      rows.push({
        f,
        num: this.floorNum(f),
        name: this.floorName(f),
        cams: cams.filter((c) => c.floor === f).length,
      });
    }
    this.floorRows = rows;
  }

  /** legacy polygonArea — shoelace, closed-agnostic. */
  private polygonArea(ring: [number, number][]): number {
    let s = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      s += a[0] * b[1] - b[0] * a[1];
    }
    return Math.abs(s) / 2;
  }

  // ── STAGE diorama (legacy setupScene values) ──────────────────────────────
  private initStage(): void {
    const canvas = this.stageCvRef.nativeElement;
    // logarithmicDepthBuffer = the legacy anti z-fight setting (setupScene):
    // the slab band shares the mass's footprint faces, and without it the
    // two transparent surfaces shimmer as the camera orbits.
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      logarithmicDepthBuffer: true,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer = renderer;

    const scene = new THREE.Scene();
    const fx = this.fx;
    // backdrop + fog from the MAP sliders — one colour so the horizon melts
    // (legacy setupScene: the fog colour ALWAYS equals the background)
    const bg = new THREE.Color().setHSL(
      fx.maphue / 360,
      fx.mapsat / 100,
      fx.mapl / 100
    );
    scene.background = bg.clone();
    scene.fog = new THREE.Fog(bg.clone(), Math.max(50, fx.fog * 0.17), fx.fog);
    // studio rig: fixed ambient + key + fill, plus the two FX-driven lights
    scene.add(new THREE.AmbientLight(0xffffff, 0.55));
    const key = new THREE.DirectionalLight(0xffffff, 0.85);
    key.position.set(250, 600, 320);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 0.3);
    fill.position.set(-300, 250, -200);
    scene.add(fill);
    // RIM GLOW — cool back-light (legacy _rimLight, FX Rim glow slider)
    const rim = new THREE.DirectionalLight(0xcfd8f0, (fx.rim / 100) * 0.45);
    rim.position.set(0, 200, -500);
    scene.add(rim);
    this.rimLight = rim;
    // OVERHEAD — white top-down light (legacy _overheadLight)
    const over = new THREE.DirectionalLight(
      0xffffff,
      (fx.overhead / 100) * 1.0
    );
    over.position.set(0, 800, 0);
    over.target.position.set(0, 0, 0);
    scene.add(over);
    scene.add(over.target);
    this.overheadLight = over;
    // SLAB GLOW — point light parked at the selected floor's mid-height
    // (legacy _slabPointLight; re-positioned on every buildSlab)
    const slabPL = new THREE.PointLight(
      new THREE.Color().setHSL(
        fx.slabhue / 360,
        fx.slabsat / 100,
        fx.slabl / 100
      ),
      (fx.slabglow / 100) * 2.0,
      600,
      1.5
    );
    slabPL.position.set(0, 50, 0);
    scene.add(slabPL);
    this.slabPointLight = slabPL;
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
    this.groundMat = groundMat;
    this.scene = scene;

    const w = canvas.clientWidth || 800;
    const h = canvas.clientHeight || 600;
    renderer.setSize(w, h, false);
    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 100000);
    const controls = new OrbitControls(this.camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 5;
    controls.maxDistance = 2000;
    controls.autoRotate = this.autoRotate;
    controls.autoRotateSpeed = 0.4;
    this.controls = controls;
    this.startStageLoop();
  }

  /** legacy easeInOutCubic. */
  private ease(t: number): number {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  private startStageLoop(): void {
    const tick = () => {
      if (!this.alive || this.floorViewOpen) return;
      this.raf = requestAnimationFrame(tick);
      // rise animation on open (legacy 500ms body + staged surroundings)
      if (this.riseStart != null) {
        const el = performance.now() - this.riseStart;
        if (this.bGroup) {
          const k = Math.min(1, el / ANIM_BODY_DURATION_MS);
          this.bGroup.scale.y = Math.max(0.001, this.ease(k));
        }
        if (this.surrGroup) {
          for (const m of this.surrGroup.children) {
            const delay =
              ANIM_SURR_FIRST_DELAY_MS +
              ((m.userData['riseDelay'] as number) || 0);
            const t = Math.max(
              0,
              Math.min(1, (el - delay) / ANIM_SURR_DURATION_MS)
            );
            m.scale.y = Math.max(0.001, this.ease(t));
          }
        }
        if (el >= this.riseMaxEnd) {
          this.riseStart = null;
          this.riseDone = true;
        }
      }
      this.controls?.update();
      if (this.renderer && this.scene && this.camera)
        this.renderer.render(this.scene, this.camera);
    };
    tick();
  }

  private startRise(): void {
    this.riseStart = performance.now();
    this.riseDone = false;
    const n = this.surrGroup ? this.surrGroup.children.length : 0;
    let lastSurrEnd = 0;
    if (n)
      lastSurrEnd =
        ANIM_SURR_FIRST_DELAY_MS +
        (n - 1) * ANIM_SURR_STAGGER_MS +
        ANIM_SURR_DURATION_MS;
    this.riseMaxEnd = Math.max(ANIM_BODY_DURATION_MS, lastSurrEnd);
  }

  private resizeStage(): void {
    const canvas = this.stageCvRef?.nativeElement;
    if (!canvas || !this.renderer || !this.camera) return;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** shape from an open local-metre ring (x=east, y=north → z=−north). */
  private ringShape(ring: [number, number][]): THREE.Shape {
    return new THREE.Shape(ring.map(([x, y]) => new THREE.Vector2(x, y)));
  }

  /** legacy roundRing — quadratic-bezier corner fillets (closed-ring math). */
  private roundRing(
    ring: [number, number][],
    radiusM: number
  ): [number, number][] {
    // ensure the closing vertex the legacy math expects
    const closed = ring.slice();
    const a = closed[0],
      z = closed[closed.length - 1];
    if (a[0] !== z[0] || a[1] !== z[1]) closed.push([a[0], a[1]]);
    if (radiusM <= 0 || closed.length < 4) return closed;
    const n = closed.length - 1;
    const out: [number, number][] = [];
    const SEGMENTS = 5;
    for (let i = 0; i < n; i++) {
      const prev = closed[(i - 1 + n) % n];
      const curr = closed[i];
      const next = closed[(i + 1) % n];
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
        const t = s / SEGMENTS;
        const omt = 1 - t;
        out.push([
          omt * omt * p1x + 2 * omt * t * curr[0] + t * t * p2x,
          omt * omt * p1y + 2 * omt * t * curr[1] + t * t * p2y,
        ]);
      }
    }
    out.push([out[0][0], out[0][1]]);
    return out;
  }

  private buildMass(): void {
    if (!this.scene) return;
    if (!this.bGroup) {
      this.bGroup = new THREE.Group();
      this.scene.add(this.bGroup);
    }
    // legacy geometry rebuild: swap the body group in place — FX
    // roundness/bevel change the mesh; the slab group is untouched
    if (this.massGroup) {
      this.bGroup.remove(this.massGroup);
      this.disposeGroup(this.massGroup);
      this.massGroup = null;
    }
    const grp = new THREE.Group();
    const fx = this.fx;
    const gold = new THREE.MeshLambertMaterial({
      color: new THREE.Color().setHSL(fx.hue / 360, fx.sat / 100, 0.65),
      transparent: fx.body < 100,
      opacity: fx.body / 100,
      side: THREE.DoubleSide,
      fog: true,
      // legacy body material: nudge the mass back in depth so the slab
      // band wins consistently over the shared footprint faces
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const edgeMat = new THREE.LineBasicMaterial({
      color: new THREE.Color().setHSL(
        fx.hue / 360,
        (fx.sat / 100) * 0.85,
        0.88
      ),
      transparent: true,
      opacity: fx.edge / 100,
      fog: true,
    });
    const roundM = (fx.round / 100) * 2.0; // 0..2 m corner fillet
    const bevelM = (fx.bevel / 100) * 2.0; // 0..2 m top bevel
    const BURY = 5.0;
    for (const p of this.parts) {
      try {
        const ring = this.roundRing(p.ring, roundM);
        const totalDepth = Math.max((p.height || 0) - (p.minHeight || 0), 1);
        const bevelT = Math.min(bevelM, totalDepth * 0.2); // cap 20% of height
        const innerDepth = Math.max(totalDepth + BURY - bevelT * 2, 0.5);
        const ex = new THREE.ExtrudeGeometry(this.ringShape(ring), {
          depth: innerDepth,
          bevelEnabled: bevelT > 0.01,
          bevelThickness: Math.max(bevelT, 0.01),
          bevelSize: bevelT * 0.7,
          bevelOffset: 0,
          bevelSegments: bevelT > 0.5 ? 4 : 3,
        });
        ex.rotateX(-Math.PI / 2); // Z-up extrusion → Y-up world
        ex.translate(0, (p.minHeight || 0) + bevelT - BURY, 0);
        // smooth the rounded corners (legacy: drop normals/uv, weld verts,
        // recompute normals — otherwise the fillets show facets)
        ex.deleteAttribute('normal');
        ex.deleteAttribute('uv');
        const geo = mergeVertices(ex, 0.05);
        geo.computeVertexNormals();
        ex.dispose();
        const mesh = new THREE.Mesh(geo, gold);
        mesh.renderOrder = 1;
        grp.add(mesh);
        const edges = new THREE.LineSegments(
          new THREE.EdgesGeometry(geo, 30),
          edgeMat
        );
        edges.renderOrder = 2;
        grp.add(edges);
      } catch {
        /* one degenerate ring must not kill the mass */
      }
    }
    this.bGroup.add(grp);
    this.massGroup = grp;
    this.bodyMat = gold;
    this.bodyEdgeMat = edgeMat;
  }

  /** selected-floor slab band — rebuilt on floor change AND on FX slab-bevel
   *  changes (legacy rebuildSlab). Shares the body's corner rounding; unlit
   *  MeshBasic (the "glow" is the flat bright colour + the slab point light). */
  private buildSlab(): void {
    if (!this.scene) return;
    if (!this.bGroup) {
      this.bGroup = new THREE.Group();
      this.scene.add(this.bGroup);
    }
    if (this.slabGroup) {
      this.bGroup.remove(this.slabGroup);
      this.slabGroup.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as THREE.Material | undefined;
        if (mat) mat.dispose();
      });
    }
    const slab = new THREE.Group();
    const fx = this.fx;
    const floorH = this.maxH / Math.max(this.floorCount, 1);
    const bottom = (this.floor - 1) * floorH + floorH * 0.04;
    const top = this.floor * floorH - floorH * 0.04;
    const slabMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color().setHSL(
        fx.slabhue / 360,
        fx.slabsat / 100,
        fx.slabl / 100
      ),
      transparent: true,
      opacity: 0.78, // legacy fixed — the "glow" is the flat bright colour
      side: THREE.DoubleSide,
      fog: true,
    });
    const slabEdge = new THREE.LineBasicMaterial({
      color: new THREE.Color().setHSL(
        fx.slabhue / 360,
        (fx.slabsat / 100) * 0.85,
        Math.min(0.95, fx.slabl / 100 + 0.1)
      ),
      transparent: true,
      opacity: fx.slabedge / 100,
      fog: true,
    });
    const roundM = (fx.round / 100) * 2.0; // shares the body's roundness
    const bevelM = (fx.slabbevel / 100) * 1.0; // 0..1 m
    for (const p of this.parts) {
      try {
        const ring = this.roundRing(p.ring, roundM);
        const totalDepth = Math.max(top - bottom, 0.05);
        const bevelT = Math.min(bevelM, totalDepth * 0.3); // cap 30% of band
        const innerDepth = Math.max(totalDepth - bevelT * 2, 0.5);
        const geo = new THREE.ExtrudeGeometry(this.ringShape(ring), {
          depth: innerDepth,
          bevelEnabled: bevelT > 0.01,
          bevelThickness: Math.max(bevelT, 0.01),
          bevelSize: bevelT * 0.7,
          bevelOffset: 0,
          bevelSegments: 2,
        });
        geo.rotateX(-Math.PI / 2);
        geo.translate(0, bottom + bevelT, 0);
        const mesh = new THREE.Mesh(geo, slabMat);
        mesh.renderOrder = 3;
        slab.add(mesh);
        const edges = new THREE.LineSegments(
          new THREE.EdgesGeometry(geo, 25),
          slabEdge
        );
        edges.renderOrder = 4;
        slab.add(edges);
      } catch {
        /* degenerate ring — skip this part */
      }
    }
    this.bGroup.add(slab);
    this.slabGroup = slab;
    this.slabMat = slabMat;
    this.slabEdgeMat = slabEdge;
    // legacy: park the glow light at the floor's mid-height
    if (this.slabPointLight)
      this.slabPointLight.position.set(0, (bottom + top) / 2, 0);
  }

  /** legacy buildSurroundingMeshes — ghost city driven by the SURROUNDINGS
   *  sliders (hue / sat / shade / visibility / edges): one SHARED Lambert body
   *  material + one SHARED edge material, rounded corners, top bevel, buried
   *  5 m, min-height culling, staged rise nearest-first. */
  private buildSurroundings(): void {
    if (!this.scene) return;
    if (this.surrGroup) {
      this.scene.remove(this.surrGroup);
      this.disposeGroup(this.surrGroup);
      this.surrGroup = null;
    }
    if (!this.surrParts.length) return;
    const fx = this.fx;
    const group = new THREE.Group();
    const bodyMat = new THREE.MeshLambertMaterial({
      color: new THREE.Color().setHSL(
        fx.surrhue / 360,
        fx.surrsat / 100,
        fx.surrl / 100
      ),
      transparent: true,
      opacity: fx.surr / 100,
      side: THREE.DoubleSide,
      fog: true,
    });
    const edgeMat = new THREE.LineBasicMaterial({
      color: new THREE.Color().setHSL(
        fx.surrhue / 360,
        (fx.surrsat / 100) * 0.9,
        Math.max(0.05, fx.surrl / 100 - 0.08)
      ),
      transparent: true,
      opacity: fx.surredge / 100,
      fog: true,
    });
    const roundM = (fx.surrround / 100) * 2.0;
    const bevelM = (fx.surrbevel / 100) * 2.0;
    const minH = fx.surrh;
    // an FX rebuild AFTER the intro rise must land the meshes at full height
    // (the rise loop has stopped — a collapsed mesh would never re-appear)
    const s0 = this.riseDone ? 1 : 0.001;
    // sort nearest-to-furthest from the origin — the rise plays in this order
    const sorted = this.surrParts
      .map((p) => {
        let sx = 0,
          sy = 0;
        for (const q of p.ring) {
          sx += q[0];
          sy += q[1];
        }
        const n = p.ring.length || 1;
        return { p, d: (sx / n) * (sx / n) + (sy / n) * (sy / n) };
      })
      .sort((a, b) => a.d - b.d);
    let i = 0;
    for (const s of sorted) {
      const p = s.p;
      // MIN HEIGHT — cull short neighbours entirely (legacy filter)
      if ((p.height || 0) - (p.minHeight || 0) < minH) continue;
      try {
        const ring = this.roundRing(p.ring, roundM);
        const totalDepth = Math.max((p.height || 0) - (p.minHeight || 0), 1);
        const bevelT = Math.min(bevelM, totalDepth * 0.2);
        const innerDepth = Math.max(totalDepth + SURR_BURY - bevelT * 2, 0.5);
        const geo = new THREE.ExtrudeGeometry(this.ringShape(ring), {
          depth: innerDepth,
          bevelEnabled: bevelT > 0.01,
          bevelThickness: Math.max(bevelT, 0.01),
          bevelSize: bevelT * 0.7,
          bevelOffset: 0,
          bevelSegments: 1,
        });
        geo.rotateX(-Math.PI / 2);
        geo.translate(0, (p.minHeight || 0) + bevelT - SURR_BURY, 0);
        const riseDelay = i * ANIM_SURR_STAGGER_MS;
        const body = new THREE.Mesh(geo, bodyMat);
        body.userData['riseDelay'] = riseDelay;
        body.scale.y = s0;
        group.add(body);
        const edges = new THREE.LineSegments(
          new THREE.EdgesGeometry(geo, 30),
          edgeMat
        );
        edges.userData['riseDelay'] = riseDelay;
        edges.scale.y = s0;
        group.add(edges);
        i++;
      } catch {
        /* one bad ring must not kill the ghost city */
      }
    }
    this.scene.add(group);
    this.surrGroup = group;
    this.surrBodyMat = bodyMat;
    this.surrEdgeMat = edgeMat;
  }

  private disposeGroup(g: THREE.Group): void {
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (mat) (Array.isArray(mat) ? mat : [mat]).forEach((x) => x.dispose());
    });
  }

  /** frame the diorama: bbox of parts → offset orbit pose. */
  private frameCamera(): void {
    if (!this.camera || !this.controls) return;
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    for (const p of this.parts)
      for (const [x, y] of p.ring) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    if (!isFinite(minX)) return;
    const cx = (minX + maxX) / 2;
    const cz = -(minY + maxY) / 2;
    const r = Math.max(maxX - minX, maxY - minY, this.maxH) * 1.6 + 12;
    this.camera.position.set(cx + r, r * 0.78, cz + r);
    this.controls.target.set(cx, this.maxH * 0.35, cz);
    this.controls.update();
  }

  // ── bottom controls (legacy Rotate / Reset / Edit plan) ──────────────────
  toggleRotate(): void {
    this.autoRotate = !this.autoRotate;
    if (this.controls) this.controls.autoRotate = this.autoRotate;
  }

  resetView(): void {
    this.ngZone.runOutsideAngular(() => this.frameCamera());
  }

  setFloor(f: number): void {
    const v = Math.min(Math.max(1, f | 0), this.floorCount);
    if (v === this.floor) return;
    this.floor = v;
    this.ngZone.runOutsideAngular(() => this.buildSlab());
  }

  onFloorInput(v: string): void {
    this.setFloor(Number(v) || 1);
  }

  // ── EFFECTS (FX) panel wiring (legacy wireFxPanel, ids → bindings) ────────
  toggleFx(): void {
    this.fxOpen = !this.fxOpen;
    // re-resolve on open — the map viewer / plan editor share the same v699
    // store, so surface the current saved look (legacy _restoreFxSettings)
    if (this.fxOpen) this.fx = { ...resolveFxValues() };
  }

  /** slider input — write the value, persist, then mutate live materials OR
   *  (roundness / bevel / min-height) schedule a debounced geometry rebuild. */
  onFx(k: FxKey, v: string): void {
    const n = parseFloat(v);
    if (!isFinite(n)) return;
    this.fx = { ...this.fx, [k]: n };
    this.saveFx();
    if (DashBuilding3dComponent.FX_GEOMETRY_KEYS.has(k)) {
      this.scheduleRebuild();
    } else {
      this.ngZone.runOutsideAngular(() => this.applyLiveFx());
    }
  }

  fxReset(): void {
    // legacy reset: every slider back to FX_DEFAULTS, then save + re-apply
    this.fx = { ...FX_DEFAULTS };
    this.saveFx();
    this.ngZone.runOutsideAngular(() => this.applyLiveFx());
    this.scheduleRebuild();
  }

  /** legacy _saveFxSettings: the FULL object (every FX_DEFAULTS key, numbers)
   *  to the VERBATIM v699 key — the map/home stages read it back. */
  private saveFx(): void {
    try {
      localStorage.setItem(FX_STORE_KEY, JSON.stringify(this.fx));
    } catch {
      /* storage unavailable */
    }
  }

  /** legacy scheduleRebuild: 180 ms debounce, then rebuild the geometry and
   *  RE-APPLY every live FX value (fresh materials default opaque/flat). */
  private scheduleRebuild(): void {
    if (this.fxT) clearTimeout(this.fxT);
    this.fxT = setTimeout(() => {
      this.fxT = null;
      this.ngZone.runOutsideAngular(() => {
        this.buildMass();
        this.buildSlab();
        this.buildSurroundings();
        this.applyLiveFx();
      });
    }, 180);
  }

  /** push the cheap FX values (colours / opacity / lights / fog) onto the
   *  live materials — legacy _reapplyAllFx minus the geometry sliders. */
  private applyLiveFx(): void {
    const fx = this.fx;
    // BUILDING — body colour + opacity + edge colour/opacity
    if (this.bodyMat) {
      this.bodyMat.color.setHSL(fx.hue / 360, fx.sat / 100, 0.65);
      this.bodyMat.opacity = fx.body / 100;
      this.bodyMat.transparent = fx.body < 100;
      this.bodyMat.needsUpdate = true;
    }
    if (this.bodyEdgeMat) {
      this.bodyEdgeMat.color.setHSL(fx.hue / 360, (fx.sat / 100) * 0.85, 0.88);
      this.bodyEdgeMat.opacity = fx.edge / 100;
    }
    // lights
    if (this.rimLight) this.rimLight.intensity = (fx.rim / 100) * 0.45;
    if (this.overheadLight)
      this.overheadLight.intensity = (fx.overhead / 100) * 1.0;
    // MAP — scene background + fog (the fog colour ALWAYS equals the bg)
    if (this.scene) {
      const bg = new THREE.Color().setHSL(
        fx.maphue / 360,
        fx.mapsat / 100,
        fx.mapl / 100
      );
      this.scene.background = bg.clone();
      if (this.scene.fog instanceof THREE.Fog) {
        this.scene.fog.color.copy(bg);
        this.scene.fog.far = fx.fog;
        this.scene.fog.near = Math.max(50, fx.fog * 0.17);
      }
    }
    // FLOOR SLAB — colour + edge + glow point light
    const sh = fx.slabhue / 360,
      ss = fx.slabsat / 100,
      sl = fx.slabl / 100;
    if (this.slabMat) this.slabMat.color.setHSL(sh, ss, sl);
    if (this.slabEdgeMat) {
      this.slabEdgeMat.color.setHSL(sh, ss * 0.85, Math.min(0.95, sl + 0.1));
      this.slabEdgeMat.opacity = fx.slabedge / 100;
    }
    if (this.slabPointLight) {
      this.slabPointLight.color.setHSL(sh, ss, sl);
      this.slabPointLight.intensity = (fx.slabglow / 100) * 2.0;
    }
    // SURROUNDINGS — shared body colour/visibility + edge colour/opacity
    const uh = fx.surrhue / 360,
      us = fx.surrsat / 100,
      ul = fx.surrl / 100;
    if (this.surrBodyMat) {
      this.surrBodyMat.color.setHSL(uh, us, ul);
      this.surrBodyMat.opacity = fx.surr / 100;
      this.surrBodyMat.transparent = fx.surr < 100;
      this.surrBodyMat.needsUpdate = true;
    }
    if (this.surrEdgeMat) {
      this.surrEdgeMat.color.setHSL(uh, us * 0.9, Math.max(0.05, ul - 0.08));
      this.surrEdgeMat.opacity = fx.surredge / 100;
    }
    // GROUND — colour
    if (this.groundMat)
      this.groundMat.color.setHSL(
        fx.groundhue / 360,
        fx.groundsat / 100,
        fx.groundl / 100
      );
  }

  // ── plan overlay (legacy openPlanOverlay/closePlanOverlay) ────────────────
  enterFloor(): void {
    if (!this.model || this.floorViewOpen) return;
    this.fvFloor = this.floor; // synced from the stage floor on entry
    this.floorViewOpen = true;
    // legacy: STOP the 3D render loop while the plan editor covers it
    cancelAnimationFrame(this.raf);
    this.cdRef.detectChanges(); // mount the *ngIf canvas
    let ok = false;
    this.ngZone.runOutsideAngular(() => {
      // legacy containment: a WebGL failure must not strand the layer
      try {
        const canvas = this.fvCvRef?.nativeElement;
        if (!canvas || !this.model) return;
        this.p3d = new P3dController(() => resolveFxValues());
        if (!this.p3d.init(canvas)) return;
        this.p3d.attachOrbit();
        this.fvBuilt = false;
        this.fvRebuild();
        ok = true;
      } catch (e) {
        console.warn('[dash-b3d] plan overlay open failed:', e);
        try {
          this.p3d?.dispose();
        } catch {
          /* already broken */
        }
        this.p3d = null;
      }
    });
    if (!ok) this.closeFloorView();
  }

  private floorEls(f: number): PlanEl[] {
    const plans = this.cameraStore.getHomePlans(this.gId);
    return ((plans[String(f)] as PlanEl[]) || []).slice();
  }

  /** legacy `_fvRebuild` — forced rebuild; first build frames the group,
   *  later rebuilds keep the user's pose (the overlay's exact flow). */
  private fvRebuild(): void {
    const m = this.model,
      p3d = this.p3d;
    if (!m || !p3d) return;
    const pose = this.fvBuilt ? p3d.orbitPose() : null;
    p3d.build(
      this.fvFloor,
      assembleFloorInput(
        m,
        (f) => this.floorEls(f),
        this.fvFloor,
        this.fvGhosts,
        { hiddenGhosts: hiddenGhostFloors }
      ),
      true
    );
    p3d.resize();
    if (pose) p3d.setOrbitPose(pose);
    else {
      p3d.fitOrbitToGroup();
      this.fvBuilt = true;
    }
    p3d.render();
  }

  fvSelect(f: number): void {
    const v = Math.min(Math.max(1, f | 0), this.floorCount);
    if (v === this.fvFloor) return;
    this.fvFloor = v;
    this.ngZone.runOutsideAngular(() => this.fvRebuild());
  }

  onFvFloorInput(v: string): void {
    this.fvSelect(Number(v) || 1);
  }

  fvToggleGhosts(): void {
    this.fvGhosts = !this.fvGhosts;
    this.ngZone.runOutsideAngular(() => this.fvRebuild());
  }

  closeFloorView(): void {
    if (this.p3d) {
      this.p3d.dispose();
      this.p3d = null;
    }
    this.floorViewOpen = false;
    // legacy: floor picked in the editor carries back to the 3D stage
    this.setFloor(this.fvFloor);
    // legacy closePlanOverlay: resume the 3D render loop
    this.ngZone.runOutsideAngular(() => this.startStageLoop());
    this.cdRef.detectChanges();
  }

  close(): void {
    this.closed.emit();
  }

  override ngOnDestroy(): void {
    this.dashShell.crumb.set(null);
    const overlay = this.overlayRef?.nativeElement;
    if (
      overlay &&
      this.overlayHome &&
      overlay.parentElement !== this.overlayHome
    )
      this.overlayHome.appendChild(overlay);
    this.alive = false;
    cancelAnimationFrame(this.raf);
    if (this.fxT) clearTimeout(this.fxT);
    window.removeEventListener('resize', this.onResize);
    if (this.p3d) {
      this.p3d.dispose();
      this.p3d = null;
    }
    this.controls?.dispose();
    if (this.scene) {
      this.scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const m = mesh.material as
          | THREE.Material
          | THREE.Material[]
          | undefined;
        if (m) (Array.isArray(m) ? m : [m]).forEach((x) => x.dispose());
      });
    }
    this.renderer?.dispose();
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.controls = null;
    this.bGroup = null;
    this.massGroup = null;
    this.slabGroup = null;
    this.surrGroup = null;
    this.bodyMat = null;
    this.bodyEdgeMat = null;
    this.slabMat = null;
    this.slabEdgeMat = null;
    this.slabPointLight = null;
    this.surrBodyMat = null;
    this.surrEdgeMat = null;
    this.groundMat = null;
    this.rimLight = null;
    this.overheadLight = null;
    super.ngOnDestroy();
  }
}
