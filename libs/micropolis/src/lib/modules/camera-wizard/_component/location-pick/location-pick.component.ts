import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Injector,
  Input,
  OnDestroy,
  Output,
  ViewChild,
  ViewEncapsulation,
} from '@angular/core';
import { BaseComponent } from '../../../../base/base.component';
import { API_SERVICE_CONFIG } from '../../../shared-module/services/http-services/api-service.service';
import { IApiServiceConfig } from '../../../shared-module/models/interfaces/i-api-service-config.interface';
import { GeoDatasetsService } from '../../../shared-module/services/geo-datasets.service';
import {
  PlaceSearchService,
  PlaceHit,
} from '../../../shared-module/services/place-search.service';
import { PickMapController } from '../../core/pick-map.controller';
import { BuildingLite } from '../../core/models/camera.model';

/** Step 1 — location pick. Owns the map host + overlays (guide banner, roads
    map search, indoor confirm card) and delegates all Mapbox work to the
    framework-free PickMapController (DECOMPOSITION D1). */
@Component({
  selector: 'lib-acam-location-pick',
  standalone: false,
  templateUrl: './location-pick.component.html',
  styleUrls: ['./location-pick.component.scss'],
  encapsulation: ViewEncapsulation.None,
})
export class LocationPickComponent
  extends BaseComponent
  implements AfterViewInit, OnDestroy
{
  @Input() env: '' | 'indoor' | 'roads' = '';
  @Output() indoorConfirmed = new EventEmitter<BuildingLite>();
  @Output() roadPlaced = new EventEmitter<{
    rId: string | null;
    lng: number;
    lat: number;
  }>();
  @Output() roadMoved = new EventEmitter<{
    rId: string | null;
    lng: number;
    lat: number;
  }>();

  @ViewChild('mapHost') mapHost!: ElementRef<HTMLDivElement>;

  geo: GeoDatasetsService;
  private search: PlaceSearchService;
  private config: IApiServiceConfig;
  private controller: PickMapController | null = null;
  private dead = false;

  buildings: BuildingLite[] = [];
  pendingBld: BuildingLite | null = null;
  guideVisible = true;

  // roads-mode map search (legacy #acam-mapsearch — indoor searches in the drawer)
  roadsQuery = '';
  roadsResults: PlaceHit[] = [];
  roadsOpen = false;

  constructor(injector: Injector) {
    super(injector);
    this.geo = injector.get(GeoDatasetsService);
    this.search = injector.get(PlaceSearchService);
    this.config = injector.get(API_SERVICE_CONFIG);
  }

  ngAfterViewInit(): void {
    // env changes are not dynamic — the root recreates the component per step
    // (*ngIf) — but resolve defensively in case that ever changes.
    const env: 'indoor' | 'roads' = this.env === 'roads' ? 'roads' : 'indoor';
    const host = this.mapHost.nativeElement;
    void (async () => {
      const buildings =
        env === 'indoor' ? await this.geo.loadBuildings() : null;
      if (env === 'roads') await this.geo.loadRoads(); // D3: roads fetched only here
      if (this.dead) return;
      this.buildings = buildings || [];
      // outside the zone: Mapbox events + rAF must not tick change detection
      this.ngZone.runOutsideAngular(() => {
        this.controller = new PickMapController(host, {
          token: this.config.MapBoxToken || '',
          geo: this.geo,
          onRoadPlaced: (p) =>
            this.ngZone.run(() => {
              this.guideVisible = false; // v784: a spot is chosen — drop the banner
              this.roadPlaced.emit(p);
            }),
          onRoadMoved: (p) => this.ngZone.run(() => this.roadMoved.emit(p)),
          onBuildingTapped: (gId) =>
            this.ngZone.run(() => this.tapBuilding(gId)),
        });
        this.controller.init(buildings, env);
        if (env === 'roads') this.controller.enterRoads();
      });
      this.cdRef.detectChanges();
    })();
  }

  /* ── indoor: pending building + confirm card (v1030 flow) ── */

  onListPick(gId: string): void {
    this.tapBuilding(gId);
  }

  onPlacePick(p: PlaceHit): void {
    // drawer places section (v1029): fly so the user can tap the right building
    this.controller?.flyTo(p.lon, p.lat, 16.5, 1100);
  }

  private tapBuilding(gId: string): void {
    const b = this.buildings.find((x) => x.gId === String(gId));
    if (!b) return;
    this.pendingBld = b;
    this.guideVisible = false; // v1030: the confirm card takes the guide's spot
    this.controller?.selectBuilding(b);
  }

  get pendingName(): string {
    const b = this.pendingBld;
    return b ? b.name || 'Building #' + b.gId : '';
  }

  get pendingMeta(): string {
    const b = this.pendingBld;
    return b
      ? '#' +
          b.gId +
          ' · ' +
          this.geo.areaLabel(b.areaCode) +
          ' · ' +
          (b.height || 0) +
          ' m'
      : '';
  }

  confirmCancel(): void {
    this.pendingBld = null;
    this.guideVisible = true; // v1030: guide returns to its spot
  }

  confirmUse(): void {
    // 3b2b: the floor-placement surface is the plan editor — hand the
    // building up so the wizard root navigates there (deviation #13 closed).
    if (this.pendingBld) this.indoorConfirmed.emit(this.pendingBld);
  }

  /* ── guide banner (v1029: shared element, env-dependent icon/wording) ── */

  get guideIcon(): string {
    return this.env === 'roads' ? 'ti-map-pin' : 'ti-building';
  }

  get guideTitle(): string {
    return this.getWordTranslate(
      this.env === 'roads'
        ? 'CAMERA_WIZARD.GUIDE_TITLE_ROAD'
        : 'CAMERA_WIZARD.GUIDE_TITLE_BUILDING'
    );
  }

  get guideSub(): string {
    return this.getWordTranslate(
      this.env === 'roads'
        ? 'CAMERA_WIZARD.GUIDE_SUB_ROAD'
        : 'CAMERA_WIZARD.GUIDE_SUB_BUILDING'
    );
  }

  /* ── roads-mode map search ── */

  onRoadsSearchInput(): void {
    const q = this.roadsQuery.trim();
    // legacy timing: 280 ms debounce, min 2 chars, limit 7. ALWAYS route
    // through the service — it bumps the sequence + clears the armed debounce
    // timer even for short queries, so shortening the query invalidates any
    // in-flight request (it resolves null on minLen).
    void this.search
      .search(q, { limit: 7, debounceMs: 280, minLen: 2 })
      .then((hits) => {
        if (this.dead) return;
        if (hits === null) {
          // short / superseded / failed — clear the section (legacy)
          this.roadsResults = [];
          this.roadsOpen = false;
          this.cdRef.detectChanges();
          return;
        }
        this.roadsResults = hits;
        this.roadsOpen = true;
        this.cdRef.detectChanges();
      });
  }

  onRoadsResult(f: PlaceHit): void {
    this.roadsQuery = f.name;
    this.roadsOpen = false;
    // zones rebuild on the flight's moveend (controller's gated handler)
    this.controller?.flyTo(f.lon, f.lat, 16, 1200);
  }

  roadsClear(): void {
    // '' bumps the service sequence + clears the armed timer, so anything
    // still in flight can never repopulate the cleared box
    void this.search.search('', { limit: 7, debounceMs: 280, minLen: 2 });
    this.roadsQuery = '';
    this.roadsResults = [];
    this.roadsOpen = false;
  }

  @HostListener('document:click', ['$event'])
  onDocClick(ev: MouseEvent): void {
    if (!this.roadsOpen) return;
    const t = ev.target as HTMLElement | null;
    if (t && !t.closest('.acam-mapsearch')) this.roadsOpen = false;
  }

  /* ── root bridge (camera-wizard.component calls these) ── */

  updateCone(rotation: number, fov: number, range: number): void {
    this.controller?.updateCone(rotation, fov, range);
  }

  clearPlacement(): void {
    this.controller?.clearPlacement();
    this.pendingBld = null;
    this.guideVisible = true; // placement abandoned — guidance returns
  }

  override ngOnDestroy(): void {
    this.dead = true;
    if (this.controller) {
      this.controller.destroy();
      this.controller = null;
    }
    super.ngOnDestroy();
  }
}
