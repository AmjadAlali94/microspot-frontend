import {
  AfterViewInit,
  Component,
  Injector,
  OnDestroy,
  ViewEncapsulation,
} from '@angular/core';
import { BaseMapComponent } from '../../core/base/base-map.component';
import { BuildingModelService } from '../../services/building-model.service';
import { BuildingModel } from '../../core/models/building.model';
import { P3dController, loadSceneSettings } from '../../core/p3d.controller';
import {
  FX_DEFAULTS,
  FX_STORE_KEY,
  FxKey,
  FxValues,
  resolveFxValues,
} from '../../core/fx-values';
import { PlanEl } from '../../core/p3d-build';
import {
  assembleFloorInput,
  hiddenGhostFloors,
} from '../../core/floor-build-input';
import { PlanElement } from '../../../camera-wizard/core/models/camera.model';

// Sub-run 3 smart root: the plan viewer screen (route /map/plan-editor/:gId —
// G2). 3a = the READ path: true-3D floor view (P3dController orbit mode) built
// from the cached building model + the REAL plans store, with floor pills.
// 3b lands the 2.5D editing canvas + tools on top. Deep links without a cached
// model show the honest open-from-the-map state until the hidden query-map
// fallback (G3) lands.
@Component({
  selector: 'app-plan-editor',
  templateUrl: './plan-editor.component.html',
  styleUrls: ['./plan-editor.component.scss'],
  standalone: false,
  encapsulation: ViewEncapsulation.None,
})
export class PlanEditorComponent
  extends BaseMapComponent
  implements AfterViewInit, OnDestroy
{
  gId = '';
  buildingName = '';
  loading = true;
  noModel = false;
  floor = 1;
  floors: number[] = [];
  /** RTSP test modal state — set by the Intel panel's play buttons. */
  streamCam: { el: PlanElement; elIdx: number } | null = null;
  /** 3b: «Edit plan» overlay visibility. */
  editMode = false;
  /** FX panel (legacy #bld3d-fx-panel / #bld3d-btn-fx): values resolved via
   *  resolveFxValues, the FULL object written back to the VERBATIM v699 key
   *  (mirrors legacy _saveFxSettings — every FX_DEFAULTS key, as numbers). */
  fxOpen = false;
  fx: FxValues = resolveFxValues();
  /** legacy #bld3d-fx-panel rows, VERBATIM order/ranges (map.html 481–609) —
   *  no step except fog (100) and surrh (1). `label`/`section` hold MAP.FX.*
   *  translation KEYS now (resolved by the | translate pipe in the template);
   *  the FxKey `k` is the real, untranslated binding. */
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
    { k: 'hue', label: 'MAP.FX.HUE', min: 0, max: 360, unit: '°' },
    { k: 'sat', label: 'MAP.FX.SATURATION', min: 0, max: 100, unit: '%' },
    { k: 'body', label: 'MAP.FX.BODY_OPACITY', min: 0, max: 100, unit: '%' },
    { k: 'rim', label: 'MAP.FX.RIM_GLOW', min: 0, max: 200, unit: '%' },
    {
      k: 'overhead',
      label: 'MAP.FX.OVERHEAD_LIGHT',
      min: 0,
      max: 200,
      unit: '%',
    },
    { k: 'edge', label: 'MAP.FX.EDGES', min: 0, max: 100, unit: '%' },
    { k: 'round', label: 'MAP.FX.ROUNDNESS', min: 0, max: 100, unit: '%' },
    { k: 'bevel', label: 'MAP.FX.TOP_BEVEL', min: 0, max: 100, unit: '%' },
    {
      k: 'fog',
      label: 'MAP.FX.FOG_DISTANCE',
      min: 400,
      max: 6000,
      step: 100,
      unit: 'm',
    },
    { sep: true },
    { section: 'MAP.FX.SEC_FLOOR_SLAB' },
    { k: 'slabhue', label: 'MAP.FX.HUE', min: 0, max: 360, unit: '°' },
    { k: 'slabsat', label: 'MAP.FX.SATURATION', min: 0, max: 100, unit: '%' },
    { k: 'slabl', label: 'MAP.FX.LIGHTNESS', min: 0, max: 100, unit: '%' },
    { k: 'slabglow', label: 'MAP.FX.GLOW', min: 0, max: 200, unit: '%' },
    { k: 'slabedge', label: 'MAP.FX.EDGES', min: 0, max: 100, unit: '%' },
    { k: 'slabbevel', label: 'MAP.FX.TOP_BEVEL', min: 0, max: 100, unit: '%' },
    { section: 'MAP.FX.SEC_SURROUNDINGS' },
    { k: 'surrhue', label: 'MAP.FX.HUE', min: 0, max: 360, unit: '°' },
    { k: 'surrsat', label: 'MAP.FX.SATURATION', min: 0, max: 100, unit: '%' },
    { k: 'surr', label: 'MAP.FX.VISIBILITY', min: 0, max: 100, unit: '%' },
    { k: 'surrl', label: 'MAP.FX.SHADE', min: 0, max: 85, unit: '%' },
    { k: 'surredge', label: 'MAP.FX.EDGES', min: 0, max: 100, unit: '%' },
    { k: 'surrround', label: 'MAP.FX.ROUNDNESS', min: 0, max: 100, unit: '%' },
    { k: 'surrbevel', label: 'MAP.FX.TOP_BEVEL', min: 0, max: 100, unit: '%' },
    {
      k: 'surrh',
      label: 'MAP.FX.MIN_HEIGHT',
      min: 0,
      max: 30,
      step: 1,
      unit: 'm',
    },
    { section: 'MAP.FX.SEC_GROUND' },
    { k: 'groundhue', label: 'MAP.FX.HUE', min: 0, max: 360, unit: '°' },
    { k: 'groundsat', label: 'MAP.FX.SATURATION', min: 0, max: 100, unit: '%' },
    { k: 'groundl', label: 'MAP.FX.LIGHTNESS', min: 0, max: 100, unit: '%' },
    { section: 'MAP.FX.SEC_MAP' },
    { k: 'maphue', label: 'MAP.FX.HUE', min: 0, max: 360, unit: '°' },
    { k: 'mapsat', label: 'MAP.FX.SATURATION', min: 0, max: 100, unit: '%' },
    { k: 'mapl', label: 'MAP.FX.LIGHTNESS', min: 0, max: 100, unit: '%' },
  ];
  private fxT: ReturnType<typeof setTimeout> | null = null;

  private buildingModel: BuildingModelService;
  private model: BuildingModel | null = null;
  private p3d: P3dController | null = null;

  constructor(injector: Injector) {
    super(injector);
    this.buildingModel = injector.get(BuildingModelService);
  }

  ngAfterViewInit(): void {
    this.gId = this.route.snapshot.paramMap.get('gId') || '';
    void this.boot();
  }

  private async boot(): Promise<void> {
    await this.cameraStore.boot();
    const list = await this.geoDatasets.loadBuildings();
    const b = list.find((x) => String(x.gId) === String(this.gId));
    this.buildingName = (b && b.name) || 'Building ' + this.gId;
    this.model = this.buildingModel.cached(this.gId);
    if (!this.model) {
      this.loading = false;
      this.noModel = true; // G3: honest state until the hidden query-map lands
      this.cdRef.detectChanges();
      return;
    }
    this.floors = Array.from(
      { length: this.model.floorCount },
      (_, i) => i + 1
    );
    // default floor = first floor WITH a camera (gate-2 review rule), else 1
    const plans = this.cameraStore.getPlans()[String(this.gId)] || {};
    const withCam = this.floors.find((f) =>
      ((plans[String(f)] as PlanEl[]) || []).some((e) => e.type === 'camera')
    );
    this.floor = withCam || 1;
    this.loading = false;
    this.cdRef.detectChanges();
    this.ngZone.runOutsideAngular(() => this.initViewer());
  }

  private onWinResize = () => {
    // legacy 12646: window resize → renderer size + ortho aspect resync
    this.p3d?.resize();
    this.p3d?.render();
  };

  private initViewer(): void {
    const canvas = document.querySelector('.pe-3d-canvas') as HTMLCanvasElement;
    if (!canvas || !this.model) return;
    this.p3d = new P3dController(() => resolveFxValues());
    if (!this.p3d.init(canvas)) return;
    this.p3d.attachOrbit();
    this.rebuild();
    window.addEventListener('resize', this.onWinResize);
  }

  /** floor context → P3dController.build (legacy _p3dEnable/_p3dBuild).
   *  `force` skips the signature cache — needed for FX/scene changes that
   *  don't alter the plan elements. The shared hidden-ghost Set (the 2.5D
   *  editor's eye toggles) filters the ±1 ghost floors. */
  private rebuild(force = false): void {
    const m = this.model,
      p3d = this.p3d;
    if (!m || !p3d) return;
    p3d.build(
      this.floor,
      assembleFloorInput(m, (f) => this.floorEls(f), this.floor, true, {
        hiddenGhosts: hiddenGhostFloors,
      }),
      force
    );
    p3d.resize();
    p3d.syncOrbitCamera();
    p3d.render();
  }

  private floorEls(f: number): PlanEl[] {
    const plans = this.cameraStore.getPlans()[String(this.gId)] || {};
    return ((plans[String(f)] as PlanEl[]) || []).slice();
  }

  selectFloor(f: number): void {
    if (f === this.floor) return;
    this.floor = f;
    this.ngZone.runOutsideAngular(() => this.rebuild());
  }

  get modelRef(): BuildingModel | null {
    return this.model;
  }

  onPlayCam(e: { el: PlanElement; elIdx: number }): void {
    this.streamCam = e;
  }

  /** leaving «Edit plan» — the 3D viewer picks up the edited plans AND the
   *  scene settings the editor's Scene panel may have changed: re-read the
   *  persisted blob, re-apply the live lights (legacy _loadSceneSettings
   *  tail via applySceneLights), and FORCE a rebuild (scene/ghost changes
   *  don't move the plan signature). Wall/floor/frame/rail colours, texture
   *  and azimuth are read live from scene_ by the build. */
  onEditExit(): void {
    this.editMode = false;
    this.ngZone.runOutsideAngular(() => {
      if (this.p3d) {
        this.p3d.scene_ = loadSceneSettings();
        this.p3d.applySceneLights();
      }
      this.rebuild(true);
    });
  }

  /* ── FX panel (legacy wireFxPanel, ids → bindings) ── */

  toggleFx(): void {
    this.fxOpen = !this.fxOpen;
    // legacy _restoreFxSettings ran before binding — re-resolve on open so
    // edits from other surfaces (dashboard viewer) show current values
    if (this.fxOpen) this.fx = resolveFxValues();
  }
  onFx(k: FxKey, v: string): void {
    const n = parseFloat(v);
    if (!isFinite(n)) return;
    this.fx = { ...this.fx, [k]: n };
    this.saveFx();
    this.scheduleFxApply();
  }
  fxReset(): void {
    // legacy reset: every slider back to FX_DEFAULTS, then save + re-apply
    this.fx = { ...FX_DEFAULTS };
    this.saveFx();
    this.scheduleFxApply();
  }
  private saveFx(): void {
    // legacy _saveFxSettings shape: the FULL object, every FX_DEFAULTS key
    // as a number, to the VERBATIM v699 key
    try {
      localStorage.setItem(FX_STORE_KEY, JSON.stringify(this.fx));
    } catch {
      /* storage unavailable */
    }
  }
  /** legacy scheduleRebuild: 180 ms debounce while dragging, then backdrop
   *  re-apply + a FORCED build (FX changes don't move the plan signature). */
  private scheduleFxApply(): void {
    if (this.fxT) clearTimeout(this.fxT);
    this.fxT = setTimeout(() => {
      this.fxT = null;
      this.applyFxNow();
    }, 180);
  }
  /** public so hosted surfaces can force an FX re-apply (task contract). */
  applyFxNow(): void {
    this.ngZone.runOutsideAngular(() => {
      this.p3d?.applyGroundMapBackdrop();
      this.rebuild(true);
    });
  }

  floorLabel(f: number): string {
    return f === 1 ? 'G' : String(f - 1);
  }

  backToMap(): void {
    this.router.navigateByUrl(this.Client.map());
  }

  override ngOnDestroy(): void {
    window.removeEventListener('resize', this.onWinResize);
    if (this.fxT) clearTimeout(this.fxT);
    if (this.p3d) {
      this.p3d.dispose();
      this.p3d = null;
    }
    super.ngOnDestroy();
  }
}
