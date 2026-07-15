// Drawer building mode — the cameras drawer's stage-time body (legacy
// `_drBldSync`, map-main.js 2440-2469, v1091): ALL floors with their cameras
// in the verbatim bldp-frow / bldp-cam row language. No identity card (v1094:
// the stage hero card below the scene already carries name + counts + X).
// Dumb-ish: reads BuildingStageStore + CameraStoreService.getPlans() and
// writes selection back through the store's single sync fan-out — the shell
// (stage floor elements) and the 2b panel react to the same tick.
import {
  Component,
  EventEmitter,
  Injector,
  Output,
  effect,
} from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { BaseMapComponent } from '../../core/base/base-map.component';
import { BuildingStageStore } from '../../store/building-stage.store';
import {
  MiniPlanElement,
  buildFloorMiniSvg,
  camPlace,
  floorFpRings,
  floorLabel,
  floorName,
  plansFloors,
} from '../../core/plan-mini';

interface DrawerCamRow {
  idx: number; // plan-element index on its floor (selection key)
  no: number; // 1-based display number within the floor
  name: string;
  place: string; // 'Room · Facility' | 'No room drawn'
}

interface DrawerFloorRow {
  fl: number;
  label: string;
  name: string;
  mini: SafeHtml; // locally generated 56×34 SVG (numbers only — safe)
  cams: DrawerCamRow[];
}

@Component({
  selector: 'app-drawer-building-mode',
  templateUrl: './drawer-building-mode.component.html',
  styleUrls: ['./drawer-building-mode.component.scss'],
  standalone: false,
})
export class DrawerBuildingModeComponent extends BaseMapComponent {
  /** Play (camera row or its ▶): the shell opens the inline live card
   *  above the camera's stage dot. */
  @Output() play = new EventEmitter<{ floor: number; idx: number }>();

  stageStore: BuildingStageStore;
  floors: DrawerFloorRow[] = [];

  private sanitizer: DomSanitizer;

  constructor(injector: Injector) {
    super(injector);
    this.stageStore = injector.get(BuildingStageStore);
    this.sanitizer = injector.get(DomSanitizer);
    // one fan-out (legacy _bldpSync → _drBldSync): every floor/selection/
    // model change rebuilds the rows; store writes may come from outside
    // the zone (map callbacks), so the effect detects changes itself.
    effect(() => {
      this.stageStore.syncTick();
      this.rebuild();
    });
  }

  private rebuild(): void {
    const gId = this.stageStore.gId();
    if (!gId) {
      this.floors = [];
      this.cdRef.detectChanges();
      return;
    }
    const model = this.stageStore.model();
    // getHomePlans (not getPlans()[gId]) so dummy-fleet towers show their
    // synthetic floors here too — the sibling building-panel, floor-view
    // overlay and building-stage.controller all read the same call.
    const plans = this.cameraStore.getHomePlans(gId) as unknown as Record<
      string,
      MiniPlanElement[]
    >;
    const rows: DrawerFloorRow[] = [];
    for (const fl of plansFloors(plans)) {
      const els = plans[String(fl)] || [];
      const cams: DrawerCamRow[] = [];
      els.forEach((e, i) => {
        if (!e || e.type !== 'camera') return;
        const place = camPlace(els, e);
        cams.push({
          idx: i,
          no: cams.length + 1,
          name: e.name || 'Camera',
          place: place
            ? place.room + (place.facility ? ' · ' + place.facility : '')
            : 'No room drawn',
        });
      });
      rows.push({
        fl,
        label: floorLabel(fl),
        name: floorName(fl),
        mini: this.sanitizer.bypassSecurityTrustHtml(
          buildFloorMiniSvg(els, floorFpRings(model, fl))
        ),
        cams,
      });
    }
    this.floors = rows;
    this.cdRef.detectChanges();
  }

  /** floor row click = floor switch only (legacy sel=-1 + sync). */
  onFloorClick(fl: number): void {
    this.stageStore.setFloor(fl);
  }

  /** cam row click = floor switch + gold select everywhere (one sync) + PLAY
   *  (legacy daily gesture: the row itself opens the inline live card). */
  onCamClick(fl: number, idx: number): void {
    if (this.stageStore.floor() !== fl) this.stageStore.floor.set(fl);
    this.stageStore.select(idx); // select() runs the sync fan-out
    this.play.emit({ floor: fl, idx });
  }

  onPlayClick(ev: MouseEvent, fl: number, idx: number): void {
    ev.stopPropagation();
    this.onCamClick(fl, idx); // select + play, same as the row click
  }
}
