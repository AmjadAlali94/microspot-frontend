// Building panel — the stage's RIGHT PANEL (legacy #bld-home-panel,
// map-main.js `_bldpBuild`/`_bldpSync` 1855-2123 + the delegated click
// handler 2208-2271; checkpoint 2b, DECOMPOSITION-2 row 9).
//
// Behaviour of record (v1096/v1099/v1110):
// · the host element carries .bld-home-panel + .open (a building is open) +
//   .stage-on (the stage landed) — the ported v1110 CSS rule
//   `.open:not(.stage-on)` keeps the panel INVISIBLE until the stage
//   animation lands, and the .stage-on skin melts the glass box away.
// · sections: FACILITIES (amber empty-state note) ABOVE FLOORS (letter +
//   56×34 mini thumbnail + count chip + gold active), then SELECTED FLOOR:
//   the map-bearing-oriented plan SVG (compass needle, numbered glass pins,
//   footprint rings), the gold «Look inside» button (F2 → honest toast via
//   the lookInside output), 4-col stats and the where-line.
// · pin click (delegated on the SVG container via data-idx) = gold select
//   everywhere + playCam output (the shell opens the inline live card);
//   facility chip = plan filter + jump to the facility's floor (v1072).
// Smart-ish: reads BuildingStageStore + CameraStoreService.getPlans() and
// writes back through the store's single sync fan-out (legacy _bldpSync).
import {
  Component,
  EventEmitter,
  HostBinding,
  Injector,
  Input,
  OnChanges,
  Output,
  effect,
} from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { BaseMapComponent } from '../../core/base/base-map.component';
import { BuildingStageStore } from '../../store/building-stage.store';
import {
  buildFloorMiniSvg,
  camPlace,
  floorFpRings,
  floorLabel,
  floorName,
  plansFloors,
} from '../../core/plan-mini';
import {
  PlanSvgElement,
  buildFacilities,
  buildFloorPlanSVG,
  facilityTint,
} from '../../core/plan-svg';

interface PanelFacChip {
  name: string;
  rgb: string; // 'rgb(r,g,b)' dot colour (editor palette)
  sub: string; // 'N rooms · M cams'
}

interface PanelFloorRow {
  fl: number;
  label: string;
  name: string;
  mini: SafeHtml; // locally generated 56×34 SVG (numbers only — safe)
  cams: number;
}

interface PanelCount {
  icon: string;
  v: number;
  l: string;
}

@Component({
  selector: 'app-building-panel',
  templateUrl: './building-panel.component.html',
  styleUrls: ['./building-panel.component.scss'],
  standalone: false,
})
export class BuildingPanelComponent
  extends BaseMapComponent
  implements OnChanges
{
  /** live map bearing — the plan rotates with the map (v1072). */
  @Input() bearing = 0;
  /** pin click = camera plan-element idx — the shell opens the live card. */
  @Output() playCam = new EventEmitter<number>();
  /** gold «Look inside» — F2: the shell shows the honest next-stage toast. */
  @Output() lookInside = new EventEmitter<void>();
  /** panel close (head X — hidden during the stage, kept for skeleton parity). */
  @Output() closed = new EventEmitter<void>();

  stageStore: BuildingStageStore;

  // v1110 timing classes — the ported CSS rule does the show/hide work:
  // .open alone (glide in flight / no model) keeps opacity 0.
  @HostBinding('class.bld-home-panel') readonly isPanel = true;
  @HostBinding('class.open') get isOpen(): boolean {
    return this.stageStore.isOpen();
  }
  @HostBinding('class.stage-on') get isStageOn(): boolean {
    return this.stageStore.stageOn();
  }

  headName = 'Building';
  headSub = '';
  facs: PanelFacChip[] = [];
  facSub = '—';
  facEmpty = false;
  facSel: string | null = null;
  floors: PanelFloorRow[] = [];
  floorsSub = '—';
  hasPlan = false;
  selfSub = '—';
  planSvg: SafeHtml | null = null;
  counts: PanelCount[] = [];
  whereName = '';
  whereRest = '';
  compassRot = 'rotate(0deg)';

  private sanitizer: DomSanitizer;

  constructor(injector: Injector) {
    super(injector);
    this.stageStore = injector.get(BuildingStageStore);
    this.sanitizer = injector.get(DomSanitizer);
    // one fan-out (legacy _bldpSync): floor/selection/model changes rebuild
    // every section; store writes may come from outside the zone.
    effect(() => {
      this.stageStore.syncTick();
      this.rebuild();
    });
  }

  /** bearing input changed (map rotated before the stage froze the pose). */
  ngOnChanges(): void {
    this.rebuild();
  }

  /** localise via the base component's synchronous helper (plan-mini + counts). */
  private tr = (k: string): string => this.getWordTranslate(k);

  /** count with a {{n}} placeholder, singular/plural key by count (rule 2). */
  private cnt(oneKey: string, manyKey: string, n: number): string {
    return this.getWordTranslate(n === 1 ? oneKey : manyKey)
      .split('{{n}}')
      .join(String(n));
  }

  private rebuild(): void {
    const gId = this.stageStore.gId();
    if (!gId) {
      this.facSel = null;
      this.floors = [];
      this.facs = [];
      this.hasPlan = false;
      this.planSvg = null;
      this.cdRef.detectChanges();
      return;
    }
    const model = this.stageStore.model();
    const plans = this.cameraStore.getHomePlans(gId) as unknown as Record<
      string,
      PlanSvgElement[]
    >;
    const floorsList = plansFloors(plans);
    const allFacs = buildFacilities(plans);
    const named = allFacs.filter((f) => f.name !== '(Unassigned)');

    // head (legacy _bldpSyncSub): name + «N cameras · M floors · K facilities»
    this.headName =
      (model && model.name) || this.getWordTranslate('MAP.BUILDING');
    const totalCams = floorsList.reduce(
      (n, fl) =>
        n +
        (plans[String(fl)] || []).filter((e) => e && e.type === 'camera')
          .length,
      0
    );
    const fc = (model && model.floorCount) || 0;
    let sub = this.cnt('MAP.CAMERA_N', 'MAP.CAMERAS_N', totalCams);
    sub +=
      ' · ' +
      (fc
        ? this.cnt('MAP.FLOOR_N', 'MAP.FLOORS_N', fc)
        : this.cnt(
            'MAP.PLANNED_FLOOR_N',
            'MAP.PLANNED_FLOORS_N',
            floorsList.length
          ));
    if (named.length)
      sub +=
        ' · ' + this.cnt('MAP.FACILITY_N', 'MAP.FACILITIES_N', named.length);
    this.headSub = sub;

    if (!floorsList.length) {
      // legacy empty state: FLOORS shows the note, everything else hides
      this.floorsSub = this.getWordTranslate('MAP.NO_PLAN_YET');
      this.floors = [];
      this.hasPlan = false;
      this.planSvg = null;
      this.facs = [];
      this.facEmpty = false;
      this.selfSub = '—';
      this.cdRef.detectChanges();
      return;
    }
    this.hasPlan = true;

    // the default-floor rule (first floor WITH a camera, else the lowest
    // planned one) lives in the SHELL now — single source of truth, no
    // double-fire. Render-clamp only: an out-of-plan store floor falls back
    // to the first planned floor for this panel's own sections.
    let floor = this.stageStore.floor();
    if (floorsList.indexOf(floor) < 0) floor = floorsList[0];

    // FACILITIES section (v1096: above Floors, amber empty-state note)
    this.facEmpty = !named.length;
    this.facSub = named.length
      ? this.cnt('MAP.FACILITY_N', 'MAP.FACILITIES_N', named.length)
      : this.getWordTranslate('MAP.NONE_YET');
    this.facs = named.length
      ? allFacs.map((f) => {
          const [r, g2, b2] = facilityTint(f.name);
          return {
            name: f.name,
            rgb: 'rgb(' + r + ',' + g2 + ',' + b2 + ')',
            sub:
              this.cnt('MAP.ROOM_N', 'MAP.ROOMS_N', f.rooms) +
              (f.cams
                ? ' · ' + this.cnt('MAP.CAM_N', 'MAP.CAMS_N', f.cams)
                : ''),
          };
        })
      : [];
    if (this.facSel && !allFacs.some((f) => f.name === this.facSel))
      this.facSel = null;

    // FLOORS rows (letter + mini thumbnail + count chip + gold active)
    this.floorsSub =
      this.cnt('MAP.FLOOR_N', 'MAP.FLOORS_N', floorsList.length) +
      ' · ' +
      this.cnt('MAP.CAM_N', 'MAP.CAMS_N', totalCams);
    this.floors = floorsList.map((fl) => {
      const fels = plans[String(fl)] || [];
      return {
        fl,
        label: floorLabel(fl, this.tr),
        name: floorName(fl, this.tr),
        mini: this.sanitizer.bypassSecurityTrustHtml(
          buildFloorMiniSvg(fels, floorFpRings(model, fl))
        ),
        cams: fels.filter((e) => e && e.type === 'camera').length,
      };
    });

    // SELECTED FLOOR card: plan SVG + counts + where-line
    const els = plans[String(floor)] || [];
    const sel = this.stageStore.selIdx();
    this.selfSub = floorName(floor, this.tr);
    this.planSvg = this.sanitizer.bypassSecurityTrustHtml(
      buildFloorPlanSVG(model, els, floor, sel, this.bearing, this.facSel)
    );
    this.compassRot = 'rotate(' + (-(this.bearing || 0)).toFixed(1) + 'deg)';
    const nOf = (t: string) => els.filter((e) => e && e.type === t).length;
    this.counts = [
      { icon: 'ti-camera', v: nOf('camera'), l: 'Cams' },
      { icon: 'ti-rectangle-vertical', v: nOf('wall'), l: 'Walls' },
      { icon: 'ti-layout-grid', v: nOf('room'), l: 'Rooms' },
      { icon: 'ti-stairs', v: nOf('stairs'), l: 'Stairs' },
    ];
    const selCam =
      sel != null && sel >= 0 && els[sel] && els[sel].type === 'camera'
        ? els[sel]
        : null;
    if (selCam) {
      const place = camPlace(els, selCam);
      this.whereName = selCam.name || this.getWordTranslate('COMMON.CAMERA');
      this.whereRest =
        floorName(floor, this.tr) +
        (place
          ? ' · ' +
            place.room +
            (place.facility ? ' (' + place.facility + ')' : '')
          : '');
    } else {
      this.whereName = '';
      this.whereRest = '';
    }
    this.cdRef.detectChanges();
  }

  /** floor row click = floor switch only (selection clears in the store). */
  onFloorClick(fl: number): void {
    this.stageStore.setFloor(fl);
  }

  /** delegated pin click on the plan SVG (data-idx, legacy data-bldp-cam):
   *  gold select everywhere + the shell opens the inline live card. */
  onPlanClick(ev: MouseEvent): void {
    const pin = (ev.target as Element | null)?.closest('[data-idx]');
    if (!pin) return;
    const idx = parseInt(pin.getAttribute('data-idx') || '', 10);
    if (!Number.isFinite(idx)) return;
    this.stageStore.select(idx); // runs the sync fan-out
    this.playCam.emit(idx);
  }

  /** facility chip: toggle the plan filter; when the current floor has none
   *  of its rooms, jump to the facility's first floor (legacy 2243-2259). */
  onFacClick(name: string): void {
    if (this.facSel === name) {
      this.facSel = null;
    } else {
      this.facSel = name;
      const gId = this.stageStore.gId();
      const plans = (gId
        ? this.cameraStore.getHomePlans(gId)
        : {}) as unknown as Record<string, PlanSvgElement[]>;
      const floor = this.stageStore.floor();
      const has = (plans[String(floor)] || []).some(
        (e) =>
          e &&
          e.type === 'room' &&
          ((e.facility || '').trim() || '(Unassigned)') === name
      );
      if (!has) {
        const f = buildFacilities(plans).find((x) => x.name === name);
        if (f && f.floors.length) {
          this.stageStore.setFloor(f.floors[0]); // syncs + rebuilds
          return;
        }
      }
    }
    this.rebuild();
  }

  /** gold «Look inside» (v1099) — F2: floor view ships with the plan editor. */
  onLookInside(ev: MouseEvent): void {
    ev.stopPropagation(); // the button lives inside the delegated plan card
    this.lookInside.emit();
  }
}
