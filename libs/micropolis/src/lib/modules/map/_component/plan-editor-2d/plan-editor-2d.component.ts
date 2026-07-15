import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  Injector,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
  ViewEncapsulation,
} from '@angular/core';
import { BaseMapComponent } from '../../core/base/base-map.component';
import { BuildingModel } from '../../core/models/building.model';
import { PlanElement } from '../../../camera-wizard/core/models/camera.model';
import { FloorPoly, floorPolygonsFor } from '../../core/plan-geometry';
import { floorLabel, floorName } from '../../core/plan-mini';
import {
  SceneSettings,
  loadSceneSettings,
  saveSceneSettings,
} from '../../core/p3d.controller';
import { hiddenGhostFloors } from '../../core/floor-build-input';
import {
  PlanCanvasState,
  PlanEnv,
  createPlanCanvasState,
} from '../../core/plan-canvas/plan-canvas-state';
import {
  badgeScreenPos,
  fitPlan,
  modelToCanvas,
  renderPlan,
  setPlanCanvasSize,
  setZoomPercent,
  zoomCenter,
} from '../../core/plan-canvas/plan-canvas-render';
import { stairParams, stairSideKeys } from '../../core/p3d-stairs';
import {
  activateTool,
  attachPlanHandlers,
  pushUndo,
} from '../../core/plan-canvas/plan-canvas-interact';
import { cellAtPoint } from '../../core/plan-canvas/plan-canvas-tracer';
import { ROOM_DEFAULT_COLOR } from '../../core/plan-canvas/plan-canvas-state';
import { buildFacilities, PlanSvgElement } from '../../core/plan-svg';
import { DrawerSeed } from '../../../camera-wizard/_component/camera-wizard/camera-wizard.component';
import { DrawerSaveValues } from '../../../camera-wizard/core/models/camera.model';

// The 2.5D floor-plan EDITOR overlay (checkpoint 3b1) — legacy
// #bld3d-plan-overlay (map.html 746–1005) + the plan-canvas engine
// (dash-building3d.js 3546–7951) split across core/plan-canvas/*.
// Hosted by the plan-editor screen behind its «Edit plan» button; 3b1 =
// render parity + select/direct/wall/door/cut/measure/erase + undo/redo;
// 3b2 adds room tracer, prompts (room + camera wizard reuse), stairs/
// furniture placement polish, live popover, FX/scene panels.
@Component({
  selector: 'app-plan-editor-2d',
  templateUrl: './plan-editor-2d.component.html',
  styleUrls: ['./plan-editor-2d.component.scss'],
  standalone: false,
  encapsulation: ViewEncapsulation.None,
})
export class PlanEditor2dComponent
  extends BaseMapComponent
  implements AfterViewInit, OnChanges, OnDestroy
{
  @Input() gId = '';
  @Input() model: BuildingModel | null = null;
  @Input() floor = 1;
  @Output() floorChange = new EventEmitter<number>();
  @Output() exit = new EventEmitter<void>();

  @ViewChild('cv', { static: true }) cvRef!: ElementRef<HTMLCanvasElement>;

  /* live popover DOM (legacy #plan-cam-live / pcl-* — updated imperatively
   * from the render rAF, so no CD churn per frame) */
  @ViewChild('pclBox', { static: true })
  pclBoxRef!: ElementRef<HTMLDivElement>;
  @ViewChild('pclImg', { static: true })
  pclImgRef!: ElementRef<HTMLImageElement>;
  @ViewChild('pclName', { static: true })
  pclNameRef!: ElementRef<HTMLSpanElement>;
  @ViewChild('pclStatus', { static: true })
  pclStatusRef!: ElementRef<HTMLSpanElement>;
  @ViewChild('pclStatusTxt', { static: true })
  pclStatusTxtRef!: ElementRef<HTMLSpanElement>;
  @ViewChild('pclEmpty', { static: true })
  pclEmptyRef!: ElementRef<HTMLDivElement>;

  st: PlanCanvasState = createPlanCanvasState();
  tool = 'select'; // legacy openPlanOverlay forces Select on open (js 10172)
  wallKind = 'solid';
  stairKind = 'straight';
  furnKind = 'desk';
  zoomMenuOpen = false;
  zoomReadout = '100%';
  rotReadout = '0°';
  zoomPresets = [25, 50, 75, 100, 150, 200, 300];
  /** room prompt state (3b2 — legacy _openPrompt Room mode) */
  promptRoom: {
    ring: number[][];
    name: string;
    kind: 'room' | 'void';
    color: string;
    labelColor: string;
    facility: string;
  } | null = null;
  facilityNames: string[] = [];
  /** camera drawer state (3b2b — G4 wizard reuse; legacy camera prompt) */
  camDrawer: {
    seed: DrawerSeed;
    editIdx: number | null;
    x: number;
    y: number;
  } | null = null;
  toastMsg = '';
  private toastT: ReturnType<typeof setTimeout> | null = null;
  /** scene panel (legacy #bld3d-scene-panel, toggled by #bld3d-scene-settings).
   *  Persists through loadSceneSettings/saveSceneSettings (key VERBATIM
   *  `microspot_scene_settings`). NOTE: there is no live 3D in the 2D editor —
   *  legacy called _p3dBuild(true)/light-intensity applies here; the plan-
   *  editor screen's viewer re-reads + re-applies on edit-mode exit. */
  sceneOpen = false;
  sceneS: SceneSettings = loadSceneSettings();
  /** shared hidden-ghost floors Set (window._hiddenGhostFloors, legacy) */
  hiddenGhosts = hiddenGhostFloors;
  /** stair rail side-controls (legacy _railSideLabels / _renderRailSides) */
  railSideLabels: Record<string, string> = {
    f1L: '1·L',
    f1R: '1·R',
    f2L: '2·L',
    f2R: '2·R',
  };
  railSideOpts = ['rail', 'solid', 'glass', 'none'];
  /** live popover state (legacy _pclState + the v1046 `reused` deviation:
   *  a worker the engine reused must NEVER be /stop-ped — killing it puts
   *  the auto-run camera into a 60 s backoff) */
  private pcl = {
    key: null as string | null,
    workerId: null as string | null,
    reused: false,
    starting: false,
    dismissedKey: null as string | null,
  };

  private env: PlanEnv | null = null;
  private detach: (() => void) | null = null;
  private rafId = 0;
  private onWinResize = () => {
    if (!this.env) return;
    setPlanCanvasSize(this.env);
    this.requestPaint();
  };

  constructor(injector: Injector) {
    super(injector);
    // legacy openPlanOverlay: _loadSceneSettings() then seed the head input
    // (`_fcInput.value = _floorColorHex`) — before the first CD pass
    this.st.floorColorHex = this.sceneS.floorColor;
    this.st.roomHatchWidth = this.sceneS.hatchW;
  }

  get floorCount(): number {
    return Math.max(1, this.model?.floorCount || 1);
  }
  get floorsDesc(): number[] {
    const out: number[] = [];
    for (let i = this.floorCount; i >= 1; i--) out.push(i);
    return out;
  }
  floorLabel(f: number): string {
    return floorLabel(f);
  }

  ngAfterViewInit(): void {
    const canvas = this.cvRef.nativeElement;
    const ctx = canvas.getContext('2d');
    if (!ctx || !this.model) return;
    const self = this;
    this.env = {
      st: this.st,
      canvas,
      ctx,
      gId: String(this.gId),
      selectedFloor: () => self.floor,
      floorCount: () => self.floorCount,
      els: (fl?: number) => self.liveEls(fl ?? self.floor),
      floorPolys: (fl?: number) => self.polysFor(fl ?? self.floor),
      commit: () => self.cameraStore.rebuildFromPlans(),
      repaint: () => self.requestPaint(),
      setFloor: (fl: number) =>
        self.ngZone.run(() => self.floorChange.emit(fl)),
      onSelectionChange: () => {
        self.syncSelectionControls();
        self.requestPaint();
      },
    };
    // 3b2 hooks: the Room tool's cell tracer + the element prompt
    this.env.cellAtPoint = (mx, my) => cellAtPoint(this.env!, mx, my);
    this.env.openPrompt = (draft) =>
      this.ngZone.run(() => this.onOpenPrompt(draft));
    // v598 _navOnly guard: while a prompt/drawer is open the canvas +
    // destructive keys must not edit (stale editIdx corruption otherwise)
    this.env.promptOpen = () => !!this.promptRoom || !!this.camDrawer;
    this.ngZone.runOutsideAngular(() => {
      setPlanCanvasSize(this.env!);
      fitPlan(this.env!);
      this.detach = attachPlanHandlers(this.env!);
      // legacy openPlanOverlay: the editor always OPENS in Select — the
      // module default 'wall' was overridden before the overlay showed
      activateTool(this.env!, 'select');
      window.addEventListener('resize', this.onWinResize);
      this.requestPaint();
    });
    this.syncReadouts();
  }

  ngOnChanges(ch: SimpleChanges): void {
    if (ch['floor'] && !ch['floor'].firstChange && this.env) {
      // floor switch: clear selection/drafts like legacy setFloor
      this.st.selectedElIdx = -1;
      this.st.grabbedVertex = null;
      this.st.wallPenLast = null;
      this.st.doorDraft = null;
      this.requestPaint();
    }
  }

  /** LIVE per-floor array inside the plans doc — created on demand so
   *  in-place mutations always land in the persisted document. */
  private liveEls(fl: number): PlanElement[] {
    const plans = this.cameraStore.getPlans();
    const gKey = String(this.gId);
    if (!plans[gKey]) plans[gKey] = {};
    const fKey = String(fl);
    if (!plans[gKey][fKey]) plans[gKey][fKey] = [];
    return plans[gKey][fKey];
  }

  private polysFor(fl: number): FloorPoly[] {
    const m = this.model;
    if (!m) return [];
    return floorPolygonsFor(m.polys as FloorPoly[], fl, m.maxH, m.floorCount);
  }

  private requestPaint(): void {
    if (this.rafId || !this.env) return;
    this.rafId = requestAnimationFrame(() => {
      this.rafId = 0;
      if (this.env) {
        renderPlan(this.env);
        // legacy renderPlan tail (dash-building3d 4559): keep the live
        // popover glued above the selected camera — every repaint re-syncs
        // (select, drag, pan, zoom, floor switch all re-render).
        try {
          this.planLiveSync();
        } catch {
          /* popover must never break the paint */
        }
        this.syncReadouts();
      }
    });
  }

  private syncReadouts(): void {
    const pct = this.st.planFitScale
      ? Math.round((this.st.planScale / this.st.planFitScale) * 100)
      : 100;
    const deg = Math.round((this.st.viewRotation * 180) / Math.PI);
    const z = pct + '%';
    const r = (((deg % 360) + 360) % 360) + '°';
    // keyboard shortcuts switch tools outside Angular — sync the rail here
    const t = this.st.activeTool;
    if (z !== this.zoomReadout || r !== this.rotReadout || t !== this.tool) {
      this.zoomReadout = z;
      this.rotReadout = r;
      this.tool = t;
      this.ngZone.run(() => this.cdRef.detectChanges());
    }
  }

  /* ── toolbar ── */

  setTool(t: string): void {
    if (!this.env) return;
    this.tool = t;
    activateTool(this.env, t);
    this.requestPaint();
  }
  onWallKind(v: string): void {
    this.st.wallKind = v;
    this.applyKindToSelection('wall', { k: v });
  }
  onStairKind(v: string): void {
    // legacy #bld3d-stair-kind change: default + full re-apply to selection
    this.st.stairKind = v;
    this.stairKind = v;
    this.applyStairToSelected();
  }
  onFurnKind(v: string): void {
    this.st.furnKind = v;
    this.applyKindToSelection('furniture', { sub: v });
  }
  /** legacy rail selects also restyle the SELECTED element of that type. */
  private applyKindToSelection(
    type: string,
    patch: Record<string, unknown>
  ): void {
    if (!this.env) return;
    const els = this.env.els();
    const el = els[this.st.selectedElIdx];
    if (el && el.type === type) {
      pushUndo(this.env);
      Object.assign(el, patch);
      this.env.commit();
    }
    this.requestPaint();
  }

  /* ── stair rail side-controls (legacy _applyStairToSelected /
        _renderRailSides / split + flip buttons, dash-building3d 9544–9655) ── */

  /** stairs tool active OR a stairs element selected (legacy showStair) */
  get showStair(): boolean {
    const els = this.env ? this.env.els() : [];
    const el = els[this.st.selectedElIdx] as unknown as {
      type?: string;
    } | null;
    return (el && el.type === 'stairs') || this.tool === 'stairs';
  }
  get stairFlippable(): boolean {
    return this.st.stairKind === 'l' || this.st.stairKind === 'u';
  }
  get stairSideKeysList(): string[] {
    return stairSideKeys(this.st.stairKind);
  }
  railSideVal(k: string): string {
    return this.st.stairRailSides[k] || this.st.stairRail;
  }

  /** legacy _applyStairToSelected — pushUndo + the exact field list +
   *  commit + repaint. Updates tool defaults implicitly (they live on st). */
  private applyStairToSelected(): void {
    if (this.env && this.st.selectedElIdx >= 0) {
      const els = this.env.els();
      const el = els[this.st.selectedElIdx] as unknown as Record<
        string,
        unknown
      > | null;
      if (el && el['type'] === 'stairs') {
        pushUndo(this.env);
        el['kind'] = this.st.stairKind;
        el['steps'] = this.st.stairSteps;
        el['rise'] = this.st.stairRise;
        el['width'] = this.st.stairWidth;
        el['railKind'] = this.st.stairRail;
        delete el['rail'];
        el['railSplit'] = this.st.stairRailSplit;
        el['railSides'] = Object.assign({}, this.st.stairRailSides);
        el['flip'] = this.st.stairFlip;
        if (this.st.stairColor) el['color'] = this.st.stairColor;
        else delete el['color'];
        el['opacity'] = this.st.stairOpacity;
        this.env.commit();
      }
    }
    this.requestPaint();
  }

  onStairSteps(v: string): void {
    this.st.stairSteps = Math.max(2, Math.min(40, parseInt(v, 10) || 12));
    this.applyStairToSelected();
  }
  onStairRise(v: string): void {
    this.st.stairRise = Math.max(0.3, parseFloat(v) || 2.8);
    this.applyStairToSelected();
  }
  onStairWidth(v: string): void {
    this.st.stairWidth = Math.max(0.4, parseFloat(v) || 1.2);
    this.applyStairToSelected();
  }
  onStairRail(v: string): void {
    this.st.stairRail = v;
    this.applyStairToSelected();
  }
  toggleRailSplit(): void {
    this.st.stairRailSplit = !this.st.stairRailSplit;
    if (
      this.st.stairRailSplit &&
      Object.keys(this.st.stairRailSides).length === 0
    ) {
      // seed each side from the unified value so toggling shows the current look
      for (const k of stairSideKeys(this.st.stairKind))
        this.st.stairRailSides[k] = this.st.stairRail;
    }
    this.applyStairToSelected();
  }
  toggleStairFlip(): void {
    this.st.stairFlip = !this.st.stairFlip;
    this.applyStairToSelected();
  }
  onRailSide(k: string, v: string): void {
    this.st.stairRailSides[k] = v;
    this.applyStairToSelected();
  }
  onStairColor(v: string): void {
    this.st.stairColor = v;
    this.applyStairToSelected();
  }
  onStairOpacity(v: string): void {
    this.st.stairOpacity = parseFloat(v) || 1;
    this.applyStairToSelected();
  }

  /** legacy _syncWallKindUI stair region (dash-building3d 11685–11704):
   *  selecting a stairs element reflects its params into the tool controls.
   *  Called from the interact module's onSelectionChange (outside Angular). */
  private syncSelectionControls(): void {
    const els = this.env ? this.env.els() : [];
    const el = els[this.st.selectedElIdx] as unknown as {
      type?: string;
      color?: string;
      opacity?: number;
    } | null;
    if (el && el.type === 'stairs') {
      const P = stairParams(el);
      this.st.stairKind = P.kind;
      this.st.stairSteps = P.steps;
      this.st.stairRise = P.rise;
      this.st.stairWidth = P.width;
      this.st.stairRail = P.railKind;
      this.st.stairRailSplit = P.railSplit;
      this.st.stairRailSides = Object.assign({}, P.railSides);
      this.st.stairFlip = P.flip;
      this.st.stairColor = el.color || '';
      this.st.stairOpacity = el.opacity != null ? el.opacity : 1;
      this.stairKind = P.kind;
    }
    this.ngZone.run(() => this.cdRef.detectChanges());
  }

  /* ── prompt (Room mode card; Camera mode = the ported wizard drawer, G4) ── */

  private onOpenPrompt(draft: {
    kind: string;
    ring?: number[][];
    x?: number;
    y?: number;
  }): void {
    if (draft.kind === 'room' && draft.ring) {
      const plans = this.cameraStore.getPlans()[String(this.gId)] || {};
      this.facilityNames = buildFacilities(
        plans as unknown as Record<string, PlanSvgElement[] | undefined>
      )
        .map((f) => f.name)
        .filter((n) => n !== '(Unassigned)');
      this.promptRoom = {
        ring: draft.ring,
        name: '',
        kind: 'room',
        color: ROOM_DEFAULT_COLOR,
        labelColor: '#383b43', // legacy v536 default room-name colour
        facility: '',
      };
      this.cdRef.detectChanges();
    } else if (draft.kind === 'camera') {
      // G4: new camera = legacy defaults (rot 0 / fov 90 / fovV 60 /
      // range 5 / tilt 0, Microspot AI defaults via seed null); edit
      // (editIdx rides on the draft) seeds from the element.
      const editIdx = (draft as { editIdx?: number }).editIdx ?? null;
      const els = this.env ? this.env.els() : [];
      const el = editIdx != null ? els[editIdx] : null;
      const isCam = !!(el && el.type === 'camera');
      this.camDrawer = {
        editIdx: isCam ? editIdx : null,
        x: draft.x ?? 0,
        y: draft.y ?? 0,
        seed: {
          name: (isCam && (el?.name as string)) || '',
          rotation: (isCam && (el?.rotation as number)) || 0,
          fov: (isCam && (el?.fov as number)) || 90,
          fovV: (isCam && (el?.fovV as number)) || 60,
          range: isCam && el?.range != null ? (el.range as number) : 5,
          tilt: (isCam && (el?.tilt as number)) || 0,
          ai: (isCam && (el?.ai as DrawerSeed['ai'])) || null,
          rtsp: (isCam && (el?.rtsp as string)) || '',
          codec: (isCam && (el?.codec as string)) || '',
          contextName: this.model?.name || 'Building',
          contextSub:
            this.floor === 1
              ? 'Ground floor plan'
              : 'Floor ' + (this.floor - 1) + ' plan',
        },
      };
      this.cdRef.detectChanges();
    }
  }

  /** legacy _commitPrompt camera branch: edit mutates in place (rtsp/codec
   *  only when non-empty, ai always); create pushes a fresh element with a
   *  uid so later edits resolve uid-first (D4). */
  onCamSaved(vals: DrawerSaveValues): void {
    const cd = this.camDrawer;
    if (!cd || !this.env) return;
    pushUndo(this.env);
    const els = this.env.els();
    const cur = cd.editIdx != null ? els[cd.editIdx] : null;
    if (cur && cur.type === 'camera') {
      cur.name = vals.name || cur.name || 'Camera';
      cur.rotation = vals.rotation;
      cur.fov = vals.fov;
      cur.fovV = vals.fovV;
      cur.range = vals.range;
      cur.tilt = vals.tilt;
      if (vals.rtsp) cur.rtsp = vals.rtsp;
      if (vals.codec) cur.codec = vals.codec;
      cur.ai = vals.ai;
    } else {
      const newCam: Record<string, unknown> = {
        type: 'camera',
        uid: this.cameraStore.newUid(),
        name: vals.name || 'Camera',
        x: cd.x,
        y: cd.y,
        rotation: vals.rotation,
        fov: vals.fov,
        fovV: vals.fovV,
        range: vals.range,
        tilt: vals.tilt,
        ai: vals.ai,
      };
      if (vals.rtsp) newCam['rtsp'] = vals.rtsp;
      if (vals.codec) newCam['codec'] = vals.codec;
      els.push(newCam as unknown as PlanElement);
    }
    this.env.commit();
    this.camDrawer = null;
    this.requestPaint();
  }

  onCamCancelled(): void {
    this.camDrawer = null;
    this.requestPaint();
  }

  saveRoom(): void {
    const p = this.promptRoom;
    if (!p || !this.env) return;
    pushUndo(this.env);
    // legacy _commitPrompt room branch (8480–8488): facility ALWAYS
    // written ('' = unassigned), default hatch opacity 0.35
    const el: Record<string, unknown> = {
      type: 'room',
      name: (p.name || '').trim() || 'Room',
      facility: (p.facility || '').trim(),
      color: p.color,
      labelColor: p.labelColor,
      opacity: 0.35,
      ring: p.ring,
    };
    if (p.kind === 'void') el['rk'] = 'void';
    this.env.els().push(el as unknown as PlanElement);
    this.env.commit();
    this.promptRoom = null;
    this.st.hoveredCellRing = null;
    this.requestPaint();
  }

  cancelRoom(): void {
    this.promptRoom = null;
    this.st.hoveredCellRing = null;
    this.requestPaint();
  }

  private showToast(msg: string): void {
    this.toastMsg = msg;
    this.cdRef.detectChanges();
    if (this.toastT) clearTimeout(this.toastT);
    this.toastT = setTimeout(() => {
      this.toastMsg = '';
      this.cdRef.detectChanges();
    }, 2600);
  }

  clearFloor(): void {
    if (!this.env) return;
    if (!confirm('Clear everything on this floor?')) return;
    pushUndo(this.env);
    const els = this.env.els();
    els.length = 0;
    this.st.selectedElIdx = -1;
    this.env.commit();
    this.requestPaint();
  }

  /* ── view pills ── */

  zoomIn(): void {
    if (this.env) zoomCenter(this.env, 1.2);
    this.requestPaint();
  }
  zoomOut(): void {
    if (this.env) zoomCenter(this.env, 1 / 1.2);
    this.requestPaint();
  }
  zoomPreset(pct: number): void {
    this.zoomMenuOpen = false;
    if (this.env) setZoomPercent(this.env, pct);
    this.requestPaint();
  }
  rotCycle(): void {
    this.st.viewRotation =
      (Math.round(this.st.viewRotation / (Math.PI / 2)) + 1) * (Math.PI / 2);
    this.requestPaint();
  }
  fitView(): void {
    if (this.env) fitPlan(this.env);
    this.requestPaint();
  }
  resetView(): void {
    this.st.viewRotation = 0;
    this.st.viewTilt = 0;
    this.requestPaint();
  }

  /* ── floors ── */

  onFloorNav(v: string): void {
    const fl = parseInt(v, 10) || 1;
    this.selectFloorNum(fl);
  }
  selectFloorNum(fl: number): void {
    if (fl !== this.floor) this.floorChange.emit(fl);
  }
  floorName(f: number): string {
    return floorName(f);
  }

  /* ── ghost-eye toggles (legacy _renderFloorsPill/_wireFloorsPill) ── */

  isAdjacent(f: number): boolean {
    return f === this.floor - 1 || f === this.floor + 1;
  }
  isGhostHidden(f: number): boolean {
    return this.isAdjacent(f) && this.hiddenGhosts.has(f);
  }
  toggleGhost(f: number, ev: Event): void {
    ev.stopPropagation(); // eye wins over the row click (legacy)
    if (this.hiddenGhosts.has(f)) this.hiddenGhosts.delete(f);
    else this.hiddenGhosts.add(f);
    // legacy also ran _p3dBuild(true) — no live 3D in the 2D editor; the
    // plan-editor screen's viewer honors the shared Set on its next build.
  }

  /* ── scene panel + floor colour (legacy wireScenePanel / #bld3d-floor-color) ── */

  toggleScene(): void {
    this.sceneOpen = !this.sceneOpen;
    // legacy syncInputs(): re-seed every bsp-* input from the persisted
    // settings on each open (another surface may have written them)
    if (this.sceneOpen) {
      this.sceneS = loadSceneSettings();
      this.st.floorColorHex = this.sceneS.floorColor;
    }
  }
  onSceneNum(
    k: 'key' | 'amb' | 'wall' | 'tex' | 'az' | 'shadow',
    v: string
  ): void {
    const n = parseFloat(v);
    if (isFinite(n)) this.sceneS[k] = n;
    saveSceneSettings(this.sceneS);
    // legacy applied _p3dKeyLight/_p3dAmbient/_p3dBuild(true) live — the 3D
    // viewer picks these up on its next build (edit-mode exit).
  }
  onSceneColor(k: 'wallColor' | 'frameColor' | 'railColor', v: string): void {
    this.sceneS[k] = v;
    saveSceneSettings(this.sceneS);
  }
  onSceneHatch(v: string): void {
    // slider maps ×100 (legacy: 0.05 m → «5»)
    this.sceneS.hatchW = parseFloat(v) / 100 || 0.05;
    this.st.roomHatchWidth = this.sceneS.hatchW;
    saveSceneSettings(this.sceneS);
    this.requestPaint();
  }
  /** shared by the head #bld3d-floor-color input AND the panel's bsp-floor —
   *  legacy mirrored each into the other; here both bind st.floorColorHex. */
  onFloorColor(v: string): void {
    this.st.floorColorHex = v;
    this.sceneS.floorColor = v;
    saveSceneSettings(this.sceneS);
    if (this.gId) {
      // legacy per-building write, byte-for-byte (write-only in legacy too —
      // effective persistence is the scene-settings blob)
      try {
        localStorage.setItem('microspot_floorColor_' + String(this.gId), v);
      } catch {
        /* storage unavailable */
      }
    }
    this.requestPaint(); // legacy also _p3dBuild(true) — no live 3D here
  }

  /* ── live popover (legacy _planLiveSync/_planLiveSetStatus/_planLiveStart/
        _planLiveHide, dash-building3d 4583–4734). DOM updated imperatively —
        planLiveSync runs on every paint from the rAF outside Angular.
        v1046 DEVIATION-FOR-SAFETY: legacy /stop-ped unconditionally; here
        every one of the three stop sites skips a `reused` engine worker. ── */

  private planLiveSync(): void {
    const box = this.pclBoxRef?.nativeElement;
    if (!box || !this.env) return;

    let el: Record<string, unknown> | null = null;
    let key: string | null = null;
    if (this.st.selectedElIdx >= 0) {
      try {
        const cand = this.env.els()[this.st.selectedElIdx] as unknown as Record<
          string,
          unknown
        >;
        if (
          cand &&
          cand['type'] === 'camera' &&
          cand['rtsp'] &&
          String(cand['rtsp']).trim()
        ) {
          el = cand;
          key =
            String(this.gId) +
            '|' +
            this.floor +
            '|' +
            this.st.selectedElIdx +
            '|' +
            cand['rtsp'];
        }
      } catch {
        /* live array unavailable mid-mutation */
      }
    }

    // Nothing eligible → tear down
    if (!el || (key && this.pcl.dismissedKey === key)) {
      if (!box.hidden) this.planLiveHide();
      return;
    }

    // New camera (or first show) → spin up its worker
    if (this.pcl.key !== key && !this.pcl.starting) {
      void this.planLiveStart(key as string, el);
    }

    // anchor above the badge (legacy v697: badgeScreenPos includes the
    // mount height so the card stays glued under tilt; project fallback)
    let c: { x: number; y: number };
    try {
      c = badgeScreenPos(this.env, el as unknown as PlanElement);
    } catch {
      c = modelToCanvas(this.env, el['x'] as number, el['y'] as number);
    }
    const cv = this.env.canvas;
    const offX = cv ? cv.offsetLeft : 0;
    const offY = cv ? cv.offsetTop : 0;
    // v695: constant small gap — a zoom-scaled gap drifted when zoomed out
    box.style.left = offX + c.x + 'px';
    box.style.top = offY + c.y - 30 + 'px';

    const nameEl = this.pclNameRef?.nativeElement;
    if (nameEl) nameEl.textContent = (el['name'] as string) || 'Camera';

    box.hidden = false;
  }

  private planLiveSetStatus(state: 'connecting' | 'live' | 'offline'): void {
    const pill = this.pclStatusRef?.nativeElement;
    const txt = this.pclStatusTxtRef?.nativeElement;
    const empty = this.pclEmptyRef?.nativeElement;
    if (pill) pill.className = 'pcl-status is-' + state;
    if (txt)
      txt.textContent =
        state === 'live'
          ? 'Live'
          : state === 'offline'
          ? 'No signal'
          : 'Connecting';
    if (empty) {
      if (state === 'live') {
        empty.style.display = 'none';
      } else {
        empty.style.display = 'flex';
        empty.innerHTML =
          state === 'offline'
            ? '<span class="pcl-empty-orb"><i class="ti ti-plug-connected-x"></i></span><span class="pcl-empty-txt">Stream unavailable</span>'
            : '<span class="pcl-empty-orb"><i class="ti ti-loader-2 pcl-spin"></i></span><span class="pcl-empty-txt">Connecting to stream…</span>';
      }
    }
  }

  private async planLiveStart(
    key: string,
    el: Record<string, unknown>
  ): Promise<void> {
    this.pcl.starting = true;
    const oldWorker = this.pcl.workerId;
    const oldReused = this.pcl.reused;
    this.pcl.key = key;
    this.pcl.workerId = null;
    this.pcl.reused = false;
    const img = this.pclImgRef?.nativeElement;
    if (img) img.removeAttribute('src');
    this.planLiveSetStatus('connecting');

    // Release the previous worker (fire and forget) — never a reused one (v1046)
    if (oldWorker && !oldReused) this.streamProbe.stop(oldWorker);

    try {
      // engine base via discovery (legacy _bld3dDiscoverProxy)
      await this.engineDiscovery.resolve();
      // Selection may have moved on while we were discovering
      if (this.pcl.key !== key) {
        this.pcl.starting = false;
        return;
      }
      const r = await fetch(this.engineDiscovery.url('/start'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: el['rtsp'] }),
      });
      const data = await r.json();
      if (this.pcl.key !== key) {
        // stale — release immediately (unless the engine reused one, v1046)
        if (data && data.id && !data.reused) this.streamProbe.stop(data.id);
        this.pcl.starting = false;
        return;
      }
      if (!data || !data.id)
        throw new Error((data && data.error) || 'no worker');
      this.pcl.workerId = data.id;
      this.pcl.reused = !!data.reused;
      if (img) {
        // Flip to "live" only once the first MJPEG frame actually paints,
        // and to "offline" if the stream errors out.
        img.onload = () => {
          if (this.pcl.key === key) this.planLiveSetStatus('live');
        };
        img.onerror = () => {
          if (this.pcl.key === key) this.planLiveSetStatus('offline');
        };
        img.src =
          this.engineDiscovery.url('/feed/' + data.id) + '?t=' + Date.now();
      }
    } catch (e) {
      // Proxy not running / camera URL invalid — keep the popover frame but
      // empty; the user still gets the name header so they know it tried.
      console.warn('[plan live]', (e as Error)?.message || e);
      if (this.pcl.key === key) this.planLiveSetStatus('offline');
    }
    this.pcl.starting = false;
  }

  private planLiveHide(): void {
    const box = this.pclBoxRef?.nativeElement;
    if (box) box.hidden = true;
    const img = this.pclImgRef?.nativeElement;
    if (img) img.removeAttribute('src');
    // v1046: only stop a worker WE created — never a reused engine worker
    if (this.pcl.workerId && !this.pcl.reused)
      this.streamProbe.stop(this.pcl.workerId);
    this.pcl.workerId = null;
    this.pcl.reused = false;
    this.pcl.key = null;
  }

  /** × button (legacy delegated #pcl-close): remember the dismissed key */
  pclDismiss(): void {
    this.pcl.dismissedKey = this.pcl.key;
    this.planLiveHide();
  }

  /** gear button → the camera drawer EDIT path for the selected camera */
  pclGear(): void {
    this.openCamEditFor(this.st.selectedElIdx);
  }

  /** public edit entry: open the camera drawer seeded from element idx */
  openCamEditFor(idx: number): void {
    if (!this.env || idx < 0) return;
    const el = this.env.els()[idx] as unknown as {
      type?: string;
      x?: number;
      y?: number;
    };
    if (!el || el.type !== 'camera') return;
    this.onOpenPrompt({
      kind: 'camera',
      x: el.x,
      y: el.y,
      editIdx: idx,
    } as { kind: string; x?: number; y?: number });
  }

  override ngOnDestroy(): void {
    this.planLiveHide(); // releases a non-reused worker (v1046)
    if (this.toastT) clearTimeout(this.toastT);
    if (this.rafId) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onWinResize);
    this.detach?.();
    this.detach = null;
    this.env = null;
    super.ngOnDestroy();
  }
}
