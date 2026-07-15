import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  HostBinding,
  Injector,
  Input,
  OnDestroy,
  Output,
  ViewChild,
  ViewEncapsulation,
} from '@angular/core';
import { BaseMapComponent } from '../../core/base/base-map.component';
import { BuildingModel } from '../../core/models/building.model';
import { P3dController } from '../../core/p3d.controller';
import { resolveFxValues } from '../../core/fx-values';
import { PlanEl } from '../../core/p3d-build';
import {
  assembleFloorInput,
  hiddenGhostFloors,
} from '../../core/floor-build-input';
import { floorLabel, floorName } from '../../core/plan-mini';

// «Look inside» read-only floor view (legacy `_fv*`, dash-building3d.js
// 2292–2568, v1097–v1099): the plan editor's EXACT true-3D look — the shared
// P3dController pipeline — in a fullscreen overlay ABOVE the building stage
// (z 500, same 0.32s dissolve). No tools, no editing state: orbit + pan +
// zoom (attachOrbit = the v1097 controls), floor pills (only floors WITH plan
// elements, legacy `_fvFloors`), the single hide-nearby-floors toggle
// (v1099), and close. Its floor state is LOCAL — pill switches never touch
// the stage/panel floor (legacy `_fvSetFloor`). Closes gate-2 flag F2.
@Component({
  selector: 'app-floor-view-overlay',
  templateUrl: './floor-view-overlay.component.html',
  styleUrls: ['./floor-view-overlay.component.scss'],
  standalone: false,
  encapsulation: ViewEncapsulation.None,
})
export class FloorViewOverlayComponent
  extends BaseMapComponent
  implements AfterViewInit, OnDestroy
{
  @Input() gId = '';
  @Input() name = '';
  @Input() startFloor = 1;
  @Input() model: BuildingModel | null = null;
  @Output() closed = new EventEmitter<void>();

  @ViewChild('cv', { static: true }) cvRef!: ElementRef<HTMLCanvasElement>;

  @HostBinding('class.bld-floor-view') hostCls = true;

  floor = 1;
  ghosts = true; // v1099 «Nearby floors» — visible by default
  floors: number[] = [];

  private p3d: P3dController | null = null;
  private closing = false;
  private closeT: ReturnType<typeof setTimeout> | null = null;
  private onResize = () => {
    if (this.p3d) {
      this.p3d.resize();
      this.p3d.render();
    }
  };

  private hostEl: ElementRef<HTMLElement>;

  constructor(injector: Injector) {
    super(injector);
    this.hostEl = injector.get(ElementRef);
  }

  ngAfterViewInit(): void {
    this.floor = this.startFloor || 1;
    this.computeFloors();
    this.cdRef.detectChanges();
    let ok = false;
    this.ngZone.runOutsideAngular(() => {
      // legacy containment (dash-building3d 2563–2567): a WebGL context
      // failure must not strand an invisible full-screen overlay — dispose
      // and bail out through the normal close path instead
      try {
        const canvas = this.cvRef?.nativeElement;
        if (!canvas || !this.model) return;
        this.p3d = new P3dController(() => resolveFxValues());
        if (!this.p3d.init(canvas)) return;
        this.p3d.attachOrbit();
        this.rebuild();
        window.addEventListener('resize', this.onResize);
        ok = true;
      } catch (e) {
        console.warn('[floorview] open failed:', e);
        try {
          this.p3d?.dispose();
        } catch {
          /* already broken */
        }
        this.p3d = null;
      }
    });
    if (!ok) {
      this.closing = true;
      this.closeT = setTimeout(() => this.ngZone.run(() => this.closed.emit()));
      return;
    }
    // insert at opacity 0, flush the initial style, then dissolve in (the
    // 0.32s stage contract) — direct classList like the legacy
    // `el.classList.add('open')` (a host binding would wait on the PARENT
    // view's change detection, and rAF freezes in hidden tabs)
    const host = this.hostEl.nativeElement;
    void host.offsetWidth;
    host.classList.add('open');
  }

  /** legacy `_fvFloors`: only floors that actually HAVE plan elements. */
  private computeFloors(): void {
    const plans = this.cameraStore.getHomePlans(String(this.gId));
    this.floors = Object.keys(plans)
      .map(Number)
      .filter(
        (n) =>
          Number.isFinite(n) &&
          ((plans[String(n)] as PlanEl[]) || []).length > 0
      )
      .sort((a, b) => a - b);
  }

  private floorEls(f: number): PlanEl[] {
    const plans = this.cameraStore.getHomePlans(String(this.gId));
    return ((plans[String(f)] as PlanEl[]) || []).slice();
  }

  /** legacy `_fvRebuild` — always a forced rebuild (it reset `_p3dSig`).
   *  First build frames the group (legacy open fit); later rebuilds keep
   *  the user's pose (setFootprint inside build() would re-centre it). */
  private built = false;
  private rebuild(): void {
    const m = this.model,
      p3d = this.p3d;
    if (!m || !p3d) return;
    const pose = this.built ? p3d.orbitPose() : null;
    p3d.build(
      this.floor,
      assembleFloorInput(m, (f) => this.floorEls(f), this.floor, this.ghosts, {
        // the editor's eye-hidden floors stay hidden here too (legacy
        // _p3dBuild always consulted the shared set)
        hiddenGhosts: hiddenGhostFloors,
      }),
      true
    );
    p3d.resize();
    if (pose) p3d.setOrbitPose(pose);
    else {
      p3d.fitOrbitToGroup();
      this.built = true;
    }
    p3d.render();
  }

  selectFloor(f: number): void {
    if (f === this.floor) return;
    this.floor = f;
    this.ngZone.runOutsideAngular(() => this.rebuild());
  }

  toggleGhosts(): void {
    this.ghosts = !this.ghosts;
    this.ngZone.runOutsideAngular(() => this.rebuild());
  }

  close(): void {
    if (this.closing) return;
    this.closing = true;
    this.hostEl.nativeElement.classList.remove('open');
    // legacy teardown waits out the dissolve (380ms) before disposing
    this.closeT = setTimeout(() => this.closed.emit(), 380);
  }

  floorLabel(f: number): string {
    return floorLabel(f, (k) => this.getWordTranslate(k));
  }

  floorName(f: number): string {
    return floorName(f, (k) => this.getWordTranslate(k));
  }

  override ngOnDestroy(): void {
    if (this.closeT) clearTimeout(this.closeT);
    window.removeEventListener('resize', this.onResize);
    if (this.p3d) {
      this.p3d.dispose();
      this.p3d = null;
    }
    super.ngOnDestroy();
  }
}
