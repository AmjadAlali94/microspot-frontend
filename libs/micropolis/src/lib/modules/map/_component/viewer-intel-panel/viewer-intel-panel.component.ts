import {
  Component,
  EventEmitter,
  Injector,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  ViewEncapsulation,
} from '@angular/core';
import { SafeHtml, DomSanitizer } from '@angular/platform-browser';
import { Subscription } from 'rxjs';
import { BaseMapComponent } from '../../core/base/base-map.component';
import { BuildingModel } from '../../core/models/building.model';
import { PlanElement } from '../../../camera-wizard/core/models/camera.model';
import {
  buildFloorMiniSvg,
  floorFpRings,
  floorLabel,
  floorName,
  footprintM2,
  MiniPlanElement,
} from '../../core/plan-mini';
import {
  buildFacilities,
  buildFloorPlanSVG,
  facilityTint,
  FacilitySummary,
  PlanSvgElement,
} from '../../core/plan-svg';
import { ringArea } from '../../core/plan-geometry';

const FLOOR_VIEW_KEY = 'microspot_floor_view'; // VERBATIM legacy key (v1064)

interface FloorRowVM {
  fl: number;
  label: string;
  name: string;
  cams: number;
  mini: SafeHtml;
}

interface CamRowVM {
  name: string;
  fov: number;
  range: number;
  rotation: number;
  aiOn: boolean;
  hasUrl: boolean;
  elIdx: number; // index inside the floor's plan-element array
}

interface FacRowVM extends FacilitySummary {
  area: number;
  tint: string; // rgb() text colour
  tintBg: string; // rgba() chip background
}

// Building-Intel side panel of the plan-editor VIEWER (legacy `bldi-*`,
// dash-building3d.js 1504–1997 + map.html 615–715): stats pills, the floor
// stack with per-floor mini SVGs, the v1064 list⇄slider floor picker
// (persisted under the legacy localStorage key), the selected-floor widget
// (large plan SVG + type counts + camera rows whose play button opens the
// RTSP test modal), the insights section, and the facilities modal
// (legacy `bld3d-fac-modal`, 2865–2960).
@Component({
  selector: 'app-viewer-intel-panel',
  templateUrl: './viewer-intel-panel.component.html',
  styleUrls: ['./viewer-intel-panel.component.scss'],
  standalone: false,
  encapsulation: ViewEncapsulation.None,
})
export class ViewerIntelPanelComponent
  extends BaseMapComponent
  implements OnInit, OnChanges, OnDestroy
{
  @Input() gId = '';
  @Input() model: BuildingModel | null = null;
  @Input() floor = 1;
  @Output() floorChange = new EventEmitter<number>();
  @Output() playCam = new EventEmitter<{ el: PlanElement; elIdx: number }>();

  // pills
  heightTxt = '—';
  floorCount = 1;
  areaTxt = '—';
  facCount = 0;

  // floors section
  floorsSub = '';
  viewMode: 'list' | 'slider' = 'list';
  rows: FloorRowVM[] = [];
  sliderPreview: SafeHtml = '';
  sliderName = '';
  sliderCams = 0;
  sliderFloor = 1;
  topLabel = '—';

  // selected floor widget
  selfName = '—';
  selfPreview: SafeHtml = '';
  selfNoPlan = false;
  nWalls = 0;
  nRooms = 0;
  nStairs = 0;
  camRows: CamRowVM[] = [];

  // insights
  insights: Array<{ tone: string; icon: string; text: string }> = [];

  // facilities modal
  facOpen = false;
  facRows: FacRowVM[] = [];
  facSub = '';

  private sanitizer: DomSanitizer;
  private storeSub: Subscription | null = null;

  constructor(injector: Injector) {
    super(injector);
    this.sanitizer = injector.get(DomSanitizer);
  }

  ngOnInit(): void {
    try {
      this.viewMode =
        (localStorage.getItem(FLOOR_VIEW_KEY) as 'list' | 'slider') || 'list';
    } catch {
      this.viewMode = 'list';
    }
    // plans writes elsewhere (e.g. the RTSP modal saving a URL) repaint the
    // has-url dots and counts
    this.storeSub = this.cameraStore.changed$.subscribe(() => {
      this.recompute();
      this.cdRef.detectChanges();
    });
  }

  ngOnChanges(): void {
    this.sliderFloor = this.floor;
    this.recompute();
  }

  /** localise via the base component's synchronous helper (plan-mini + counts). */
  private tr = (k: string): string => this.getWordTranslate(k);

  /** count with a {{n}} placeholder, singular/plural key by count (rule 2). */
  private cnt(oneKey: string, manyKey: string, n: number): string {
    return this.getWordTranslate(n === 1 ? oneKey : manyKey)
      .split('{{n}}')
      .join(String(n));
  }

  private floorEls(f: number): PlanElement[] {
    const plans = this.cameraStore.getPlans()[String(this.gId)] || {};
    return (plans[String(f)] || []).slice();
  }

  private recompute(): void {
    const m = this.model;
    this.floorCount = Math.max(1, m?.floorCount || 1);
    this.heightTxt = m ? m.maxH.toFixed(1) + ' m' : '—';
    const m2 = footprintM2(m);
    this.areaTxt = m2 > 0 ? Math.round(m2).toLocaleString() + ' m²' : '—';

    const plans = this.cameraStore.getPlans()[String(this.gId)] || {};
    const facs = buildFacilities(
      plans as unknown as Record<string, PlanSvgElement[] | undefined>
    );
    this.facCount = facs.filter((f) => f.name !== '(Unassigned)').length;

    // floor stack (legacy: floorCount → 1, EVERY floor)
    let totalCams = 0;
    const rows: FloorRowVM[] = [];
    for (let i = this.floorCount; i >= 1; i--) {
      const els = this.floorEls(i);
      const cams = els.filter((e) => e && e.type === 'camera').length;
      totalCams += cams;
      rows.push({
        fl: i,
        label: floorLabel(i, this.tr),
        name: floorName(i, this.tr),
        cams,
        mini: this.sanitizer.bypassSecurityTrustHtml(
          buildFloorMiniSvg(
            els as unknown as MiniPlanElement[],
            floorFpRings(m, i)
          )
        ),
      });
    }
    this.rows = rows;
    this.floorsSub =
      this.cnt('MAP.FLOOR_N', 'MAP.FLOORS_N', this.floorCount) +
      ' · ' +
      (totalCams === 0
        ? this.getWordTranslate('MAP.NO_CAMS')
        : this.cnt('MAP.CAM_N', 'MAP.CAMS_N', totalCams));
    this.topLabel = floorLabel(this.floorCount, this.tr);

    this.syncSlider(this.sliderFloor);
    this.buildSelected(this.floor);
    this.buildInsights(totalCams, m2);
  }

  /** legacy _bldiSyncFloorSlider — live preview while dragging. */
  private syncSlider(f: number): void {
    this.sliderName = floorName(f, this.tr);
    this.sliderCams = this.floorEls(f).filter(
      (e) => e && e.type === 'camera'
    ).length;
    this.sliderPreview = this.largeSvg(f);
  }

  private largeSvg(f: number): SafeHtml {
    const svg = buildFloorPlanSVG(
      this.model,
      this.floorEls(f) as unknown as PlanSvgElement[],
      f,
      null,
      0
    );
    return this.sanitizer.bypassSecurityTrustHtml(svg || '');
  }

  /** legacy _bldiBuildSelectedFloorWidget. */
  private buildSelected(f: number): void {
    this.selfName = floorName(f, this.tr);
    const els = this.floorEls(f);
    const svg = buildFloorPlanSVG(
      this.model,
      els as unknown as PlanSvgElement[],
      f,
      null,
      0
    );
    this.selfNoPlan = !svg;
    this.selfPreview = this.sanitizer.bypassSecurityTrustHtml(svg || '');
    let walls = 0,
      rooms = 0,
      stairs = 0;
    const camRows: CamRowVM[] = [];
    for (let ei = 0; ei < els.length; ei++) {
      const el = els[ei];
      if (!el) continue;
      if (el.type === 'wall') walls++;
      else if (el.type === 'room') rooms++;
      else if (el.type === 'stairs') stairs++;
      else if (el.type === 'camera') {
        const ai = el.ai as {
          detection?: unknown;
          behaviour?: unknown;
          tags?: unknown[];
        } | null;
        camRows.push({
          name:
            el.name ||
            this.getWordTranslate('COMMON.CAMERA') + ' ' + (camRows.length + 1),
          fov: Math.round(el.fov || 90),
          range: el.range || 8,
          rotation: Math.round(el.rotation || 0),
          aiOn: !!(
            ai &&
            (ai.detection || ai.behaviour || (ai.tags && ai.tags.length))
          ),
          hasUrl: !!(el.rtsp && String(el.rtsp).trim()),
          elIdx: ei,
        });
      }
    }
    this.nWalls = walls;
    this.nRooms = rooms;
    this.nStairs = stairs;
    this.camRows = camRows;
  }

  /** legacy insights (v674): empty cams / empty floors / density read. */
  private buildInsights(totalCams: number, area: number): void {
    const items: Array<{ tone: string; icon: string; text: string }> = [];
    let emptyFloors = 0;
    for (let i = 1; i <= this.floorCount; i++) {
      if (!this.floorEls(i).some((e) => e && e.type === 'camera'))
        emptyFloors++;
    }
    if (totalCams === 0) {
      items.push({
        tone: 'warn',
        icon: 'ti-alert-triangle',
        text: this.getWordTranslate('MAP.INS_NO_CAMERAS'),
      });
    } else if (emptyFloors > 0) {
      items.push({
        tone: 'warn',
        icon: 'ti-alert-triangle',
        text: this.cnt(
          'MAP.INS_EMPTY_FLOOR_N',
          'MAP.INS_EMPTY_FLOORS_N',
          emptyFloors
        ),
      });
    }
    if (area > 0 && totalCams > 0) {
      const perCam = Math.round(area / totalCams);
      if (perCam > 0)
        items.push({
          tone: 'info',
          icon: 'ti-ruler-measure',
          text: this.getWordTranslate('MAP.INS_PER_CAM')
            .split('{{n}}')
            .join(perCam.toLocaleString()),
        });
    }
    this.insights = items;
  }

  /* ── interactions ── */

  onFloorRow(f: number): void {
    if (f !== this.floor) this.floorChange.emit(f);
  }

  onSliderInput(v: string): void {
    const f = parseInt(v, 10) || 1;
    this.sliderFloor = f;
    this.syncSlider(f); // live preview while dragging (legacy)
    if (f !== this.floor) this.floorChange.emit(f);
  }

  setViewMode(mode: 'list' | 'slider'): void {
    this.viewMode = mode;
    try {
      localStorage.setItem(FLOOR_VIEW_KEY, mode);
    } catch {
      /* private mode */
    }
    if (mode === 'slider') {
      this.sliderFloor = this.floor;
      this.syncSlider(this.floor);
    }
  }

  onPlay(row: CamRowVM): void {
    const el = this.floorEls(this.floor)[row.elIdx];
    if (el && el.type === 'camera') this.playCam.emit({ el, elIdx: row.elIdx });
  }

  /* ── facilities modal (legacy openFacilitiesModal) ── */

  openFacilities(): void {
    const plans = this.cameraStore.getPlans()[String(this.gId)] || {};
    const facs = buildFacilities(
      plans as unknown as Record<string, PlanSvgElement[] | undefined>
    );
    let totalCams = 0,
      totalRooms = 0;
    this.facRows = facs.map((f) => {
      totalCams += f.cams;
      totalRooms += f.rooms;
      // sum room areas per facility (legacy shoelace per ring)
      let area = 0;
      for (const fk of Object.keys(plans)) {
        for (const el of plans[fk] || []) {
          if (
            el &&
            el.type === 'room' &&
            el.ring &&
            (String(el['facility'] || '').trim() || '(Unassigned)') === f.name
          )
            area += Math.abs(ringArea(el.ring as number[][]));
        }
      }
      const [r, g, b] = facilityTint(f.name === '(Unassigned)' ? '' : f.name);
      return {
        ...f,
        area,
        tint: `rgb(${r},${g},${b})`,
        tintBg: `rgba(${r},${g},${b},0.22)`,
      };
    });
    this.facSub =
      this.cnt('MAP.FACILITY_N', 'MAP.FACILITIES_N', facs.length) +
      ' · ' +
      this.cnt('MAP.ROOM_N', 'MAP.ROOMS_N', totalRooms) +
      ' · ' +
      this.cnt('MAP.TOTAL_CAMERA_N', 'MAP.TOTAL_CAMERAS_N', totalCams);
    this.facOpen = true;
  }

  onFacRow(f: FacRowVM): void {
    const fl = f.floors[0] || 1;
    if (fl !== this.floor) this.floorChange.emit(fl);
    this.facOpen = false;
  }

  floorList(fls: number[]): string {
    return fls.map((f) => floorLabel(f, this.tr)).join(', ');
  }

  override ngOnDestroy(): void {
    this.storeSub?.unsubscribe();
    super.ngOnDestroy();
  }
}
