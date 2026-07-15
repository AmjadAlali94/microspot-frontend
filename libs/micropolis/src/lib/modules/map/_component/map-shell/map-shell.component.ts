import {
  AfterViewInit,
  Component,
  ElementRef,
  Injector,
  OnDestroy,
  ViewChild,
  ViewEncapsulation,
  effect,
} from '@angular/core';
import type mapboxgl from 'mapbox-gl';
import { BaseMapComponent } from '../../core/base/base-map.component';
import { installRafShim, uninstallRafShim } from '../../../../utils/raf-shim';
import { MapShellController } from '../../core/map-shell.controller';
import { FleetLayers } from '../../core/fleet-layers';
import { FleetService } from '../../services/fleet.service';
import { mergeHomePlans } from '../../core/synthetic-plans';
import { BuildingStageController } from '../../core/building-stage.controller';
import { StageLiveCard } from '../../core/stage-live-card';
import { openLivePopup, closeLivePopup } from '../../core/live-popup';
import { PlanElement } from '../../../camera-wizard/core/models/camera.model';
import { TreeCamRecord, TreeRowAction } from '../../core/models/map-tree.model';
import { BuildingStageStore } from '../../store/building-stage.store';
import { BuildingModelService } from '../../services/building-model.service';
import { BuildingModel } from '../../core/models/building.model';
import {
  MiniPlanElement,
  footprintM2,
  plansFloors,
} from '../../core/plan-mini';

// The map universe is one cohesive imperative artifact (Mapbox + a canvas
// overlay + 3D building layers). The controller (framework-free) owns it all;
// this smart component hosts the canvas, HUD, banner and drawer, and bridges
// engine status → the banner. Sub-run 1a: MapShell (map + badges + selection +
// coverage + live popup + HUD + banner). See map/DECOMPOSITION.md.
@Component({
  selector: 'app-map-shell',
  templateUrl: './map-shell.component.html',
  styleUrls: ['./map-shell.component.scss'],
  standalone: false,
  encapsulation: ViewEncapsulation.None,
})
export class MapShellComponent
  extends BaseMapComponent
  implements AfterViewInit, OnDestroy
{
  private controller: MapShellController | null = null;
  /** dummy-fleet map layers (task 4b) — built lazily on onNetworkReady */
  private fleetLayers: FleetLayers | null = null;
  private fleet: FleetService;
  private stopStatus: (() => void) | null = null;
  toastMsg = '';
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  // ── building stage (checkpoint 2a) ───────────────────────────────────────
  @ViewChild('stageHost') stageHostRef!: ElementRef<HTMLElement>;
  private stageController: BuildingStageController | null = null;
  /** 2b: inline live card above the selected camera dot. */
  private liveCard: StageLiveCard | null = null;
  stageStore: BuildingStageStore;
  private buildingModel: BuildingModelService;
  private kickInterval: ReturnType<typeof setInterval> | null = null;
  heroName = '';
  heroSub = '';
  heroHeight = '—';
  heroArea = '—';
  /** 2b: live map bearing → the panel's plan orientation (v1072). Refreshed
   *  on every sync fan-out; frozen once the stage is up (map stops moving). */
  stageBearing = 0;

  constructor(injector: Injector) {
    super(injector);
    this.fleet = injector.get(FleetService);
    this.stageStore = injector.get(BuildingStageStore);
    this.buildingModel = injector.get(BuildingModelService);
    // one sync fan-out (legacy _bldpSync): floor/selection/model changes move
    // the stage floor elements + the hero chips together. Store writes can
    // come from outside the zone (map callbacks) — the effect detects itself.
    effect(() => {
      this.stageStore.syncTick();
      // one-shot heavy Three rebuild — must not run inside the zone
      this.ngZone.runOutsideAngular(() => this.stageController?.setFloor());
      this.refreshHero();
    });
  }

  ngAfterViewInit(): void {
    const host = document.querySelector('.map-screen') as HTMLElement;
    this.ngZone.runOutsideAngular(() => {
      installRafShim(); // hidden-tab keepalive (robots precedent)
      void this.cameraStore.boot();
      void this.geoIndex.load();
      this.controller = new MapShellController(host, {
        token: this.apiConfig.MapBoxToken || '',
        styleUrl: this.apiConfig.MapBoxStyle || '',
        cameraStore: this.cameraStore,
        geoDatasets: this.geoDatasets,
        geoIndex: this.geoIndex,
        onCameraOpen: (cam, lng, lat) => {
          const map = this.controller?.mapInstance;
          if (map)
            openLivePopup(
              map,
              {
                streamProbe: this.streamProbe,
                engineDiscovery: this.engineDiscovery,
              },
              cam as { name?: string; rtsp?: string | null },
              lng,
              lat
            );
        },
        onBuildingOpen: (gId, lng, lat) => {
          // checkpoint 2a: glide → early model query → stage (D7 toast retired)
          this.ngZone.run(() => this.openBuilding(gId, lng, lat));
        },
        // 4b: the fleet layers (re)install after every network setup — the
        // map-event context is already outside the zone
        onNetworkReady: () => void this.installFleet(),
      });
      this.controller.init();
      // the stage controller lives next to the map controller, outside the
      // zone (Three render loop must not tick change detection).
      this.stageController = new BuildingStageController(
        this.stageHostRef.nativeElement,
        {
          map: () => this.controller?.mapInstance ?? null,
          store: this.stageStore,
          geo: this.geoDatasets,
          cameraStore: this.cameraStore,
          onClosed: () => this.ngZone.run(() => this.onStageClosed()),
          // 2b: stationary tap on a camera dot → select + inline live card
          onCamTapped: (idx) => this.ngZone.run(() => this.openStageCam(idx)),
          // 2b: the card follows its dot every frame (legacy playTick) —
          // pure DOM positioning, stays outside the zone
          onFrame: () => this.liveCard?.tick(),
          // 2b: floor switch closes the inline card ONLY when the open
          // card belongs to a DIFFERENT floor than the new one (legacy
          // 2499) — cross-floor play opens the card for the new floor
          // BEFORE the deferred sync rebuild fires this hook.
          onFloorSwitched: () => {
            const lc = this.liveCard;
            if (lc && lc.isOpen && lc.floor !== this.stageStore.floor())
              lc.close();
          },
        }
      );
      // the card lives in the stage host (fixed, full-viewport) — its
      // projection is window-space px from projectFloorDot.
      this.liveCard = new StageLiveCard(this.stageHostRef.nativeElement, {
        // null when the engine is unreachable → the card's honest offline
        // state instead of a fetch storm (YouTube never consults this)
        engineBase: () =>
          this.engineStatus.status$.value.reachable
            ? this.engineDiscovery.base
            : null,
      });
      // engine status → banner. Outside the zone: the interval + fetches must
      // not tick app-wide change detection; the banner detects changes itself.
      this.stopStatus = this.engineStatus.start(5000);
    });
  }

  override ngOnDestroy(): void {
    closeLivePopup();
    if (this.stopStatus) this.stopStatus();
    if (this.kickInterval) clearInterval(this.kickInterval);
    if (this.liveCard) {
      this.liveCard.destroy(); // stops the stream (never a reused worker)
      this.liveCard = null;
    }
    if (this.stageController) {
      this.stageController.destroy();
      this.stageController = null;
    }
    if (this.fleetLayers) {
      this.fleetLayers.destroy(); // markers + listeners (before the map dies)
      this.fleetLayers = null;
    }
    if (this.controller) {
      this.controller.destroy();
      this.controller = null;
    }
    uninstallRafShim();
    super.ngOnDestroy();
  }

  // HUD outputs
  onZoomIn(): void {
    this.controller?.zoomIn();
  }
  onZoomOut(): void {
    this.controller?.zoomOut();
  }
  onToggleDrawer(): void {
    this.drawerStore.toggleOpen();
  }
  onToggleSearch(): void {
    if (this.drawerStore.searchMode()) this.drawerStore.exitSearch();
    else this.drawerStore.enterSearch();
  }
  /** the drawer already flipped the signal — just apply it to the map */
  onToggleNetwork(): void {
    this.controller?.toggleNetwork(this.drawerStore.networkOn());
  }
  /** topbar boundaries button (legacy show-all-boundaries-btn, map.html 78) */
  onToggleAllBoundaries(): void {
    const c = this.controller;
    if (!c) return;
    c.toggleAllBoundaries(
      this.geoIndex.displayFeatures(this.geoIndex.features)
    );
  }
  get allBoundariesOn(): boolean {
    return this.controller?.showAllBoundaries ?? false;
  }
  goDetectionLog(): void {
    this.router.navigateByUrl(this.Client.detectionLog());
  }
  goRobots(): void {
    this.router.navigateByUrl(this.Client.robots());
  }

  // ── dummy fleet (4b) ───────────────────────────────────────────────────────

  /** Fleet map layers — created once, re-installed after every network setup
   *  (install() is idempotent; a style wipe drops the sources). The dataset
   *  is optional: an empty fleet installs nothing. */
  private async installFleet(): Promise<void> {
    const records = await this.fleet.load();
    const c = this.controller;
    const map = c?.mapInstance;
    if (!records.length || !c || !map) return;
    // tower journey: the home surfaces (panel/stage/Look-inside) read synthetic
    // plans for dummy towers via getHomePlans — real plans always win, and the
    // synthetic data never enters the store/sync/editor (legacy _dmEnsurePlansWrap).
    this.cameraStore.setHomePlansProvider((gId, real) =>
      mergeHomePlans(real, this.fleet.syntheticPlansFor(gId))
    );
    if (!this.fleetLayers) {
      this.fleetLayers = new FleetLayers(map, {
        records,
        onOpenCam: (o) =>
          this.playFleetCam(o.name, o.sub, o.stream, o.lngLat[0], o.lngLat[1]),
        // the tower pill takes the SAME building journey as a real badge
        // (legacy _dmOpenTower → panel/stage; v1107 any-building rule)
        onOpenTower: (gId, lng, lat) =>
          this.ngZone.run(() => this.openBuilding(gId, lng, lat)),
        // gIds owned by real store building markers — pills skip them
        realGIds: () => {
          const s = new Set<string>();
          for (const rc of this.cameraStore.list()) {
            if (
              rc &&
              rc.gId != null &&
              String(rc.kind || '')
                .toLowerCase()
                .indexOf('road') < 0
            )
              s.add(String(rc.gId));
          }
          return s;
        },
        buildingTailPx: (lng, lat) => c.buildingTailPx(lng, lat),
      });
      c.registerStemLayers('dm-cams-pt', 'dm-cams-pt-probe');
    }
    this.fleetLayers.install();
  }

  /** legacy _dmOpenCam: fly to the fleet camera, then the NORMAL live popup
   *  with noAi — a straight YouTube iframe, never POST /start. */
  private playFleetCam(
    name: string,
    sub: string | undefined,
    stream: string | undefined,
    lng: number,
    lat: number
  ): void {
    const map = this.controller?.mapInstance;
    if (!this.controller || !map) return;
    this.controller.flyToPoint(lng, lat, 17.2);
    map.once('moveend', () =>
      openLivePopup(
        map,
        {
          streamProbe: this.streamProbe,
          engineDiscovery: this.engineDiscovery,
        },
        {
          name: name + (sub ? ' · ' + sub : ''),
          rtsp: stream || '',
          noAi: true,
        },
        lng,
        lat
      )
    );
  }

  // ── drawer wiring (sub-run 1b) ─────────────────────────────────────────────
  onCamPlay(cam: TreeCamRecord): void {
    // dummy fleet (v1105): street/outdoor → fly + engine-blind iframe popup;
    // indoor → the full tower journey (legacy _dmPlay → _dmOpenTower).
    if (cam.dummy) {
      const lng = cam.type === 'in' ? cam.bLng : cam.lng;
      const lat = cam.type === 'in' ? cam.bLat : cam.lat;
      if (lng == null || lat == null) return;
      const c = this.controller;
      if (!c) return;
      if (cam.type === 'in' && cam.gId != null) {
        // synthetic plans give the stage its floors + cameras (getHomePlans)
        this.openBuilding(String(cam.gId), lng, lat);
        return;
      }
      // legacy _dmPlay: sub = venue (outdoor) / road name (street)
      this.playFleetCam(
        cam.name,
        cam.type === 'out' ? cam.venue : cam.roadName,
        cam.stream,
        lng,
        lat
      );
      return;
    }
    const rec = this.cameraStore.get(cam.id);
    if (!rec) return;
    let lng: number | null | undefined = null;
    let lat: number | null | undefined = null;
    if (cam.type === 'st') {
      lng = cam.lng;
      lat = cam.lat;
    } else {
      lng = cam.bLng;
      lat = cam.bLat;
    }
    if (lng == null || lat == null || !isFinite(lng) || !isFinite(lat)) return;
    this.controller?.flyAndOpen(rec, lng, lat);
  }

  onTreeAction(a: TreeRowAction): void {
    const c = this.controller;
    if (!c) return;
    if (a.kind === 'place') {
      c.flyToPoint(a.lng, a.lat, 16.5);
    } else if (a.kind === 'area') {
      const feats = this.geoIndex.areaBoundary(a.areaCode);
      void c.toggleBoundary(
        'area_' + a.areaCode,
        this.geoIndex.displayFeatures(feats),
        this.geoIndex.multiCentroid(feats),
        13.5
      );
    } else if (a.kind === 'sector') {
      const feats = this.geoIndex.sectorBoundary(a.sectorId);
      void c.toggleBoundary(
        'sector_' + a.sectorId,
        this.geoIndex.displayFeatures(feats),
        this.geoIndex.multiCentroid(feats),
        10.5
      );
    } else if (a.kind === 'grp') {
      const feats = this.geoIndex.groupBoundary(a.sectorId, a.base);
      void c.toggleBoundary(
        'grp_' + a.sectorId + '_' + a.base.replace(/[^a-zA-Z0-9]/g, '_'),
        this.geoIndex.displayFeatures(feats),
        this.geoIndex.multiCentroid(feats),
        12
      );
    } else if (a.kind === 'building') {
      void this.geoDatasets.loadBuildings().then((list) => {
        const b = list.find((x) => String(x.gId) === String(a.gId));
        if (b) c.flyToPoint(b.lng, b.lat, 16.8);
      });
    } else if (a.kind === 'road') {
      void c.clickRoad(a.rId, a.lng, a.lat);
    }
  }

  onPlacePick(p: { lng: number; lat: number }): void {
    this.controller?.flyToPoint(p.lng, p.lat, 16.2);
  }

  // ── building stage flow (checkpoint 2a) ────────────────────────────────────

  /**
   * Badge / 3D-building click → the glide + stage sequence.
   * v1078: skip the glide entirely when the camera already sits on the
   * building (distance ≤ 0.0004° and zoom ≥ 16.4); v1089: easeTo, NOT flyTo —
   * a direct interpolation with no parabolic zoom-out arc, KEEPING
   * pitch/bearing so the pose-matched stage is perfectly continuous.
   * The model query kicks EARLY during the flight (v1078).
   */
  private openBuilding(gId: string, lng: number, lat: number): void {
    const map = this.controller?.mapInstance;
    if (!map) return;
    closeLivePopup();
    this.controller?.clearBoundary();
    // a reopen inside the 450ms dispose window must defuse the stale timer NOW
    // (before the async model load) or it resets this fresh open mid-flight
    this.stageController?.cancelPendingClose();
    this.stageStore.openFor(gId);
    try {
      const c0 = map.getCenter();
      const away =
        Math.hypot(c0.lng - lng, c0.lat - lat) > 0.0004 || map.getZoom() < 16.4;
      if (away)
        map.easeTo({
          center: [lng, lat],
          zoom: Math.max(map.getZoom(), 16.5),
          duration: 480,
        });
    } catch {
      /* glide best-effort — the stage can still open */
    }
    this.kickModelEarly(map, gId, lng, lat);
  }

  /**
   * v1078 early-kick: don't wait out the whole glide — start the footprint
   * query as soon as the camera is close enough that the query can't hijack
   * it (zoom ≥ 15.6 + nearly centred), else at moveend. Guarded once.
   */
  private kickModelEarly(
    map: mapboxgl.Map,
    gId: string,
    lng: number,
    lat: number
  ): void {
    if (this.kickInterval) clearInterval(this.kickInterval);
    let kicked = false;
    const tryKick = () => {
      if (kicked) return;
      kicked = true;
      if (this.kickInterval) {
        clearInterval(this.kickInterval);
        this.kickInterval = null;
      }
      void this.loadAndOpen(map, gId, lng, lat);
    };
    this.kickInterval = setInterval(() => {
      try {
        if (!map.isMoving()) {
          tryKick();
          return;
        }
        const c = map.getCenter();
        if (
          map.getZoom() >= 15.6 &&
          Math.hypot(c.lng - lng, c.lat - lat) < 0.002
        )
          tryKick();
      } catch {
        tryKick();
      }
    }, 100);
    try {
      map.once('moveend', () => setTimeout(tryKick, 40));
    } catch {
      /* map torn down */
    }
    setTimeout(() => {
      try {
        if (!map.isMoving()) tryKick();
      } catch {
        tryKick();
      }
    }, 0);
  }

  /** Model query (per-gId cached in the service) → stage opens the instant
   *  the glide settles (moveend, no pad — v1089 "one continuous motion"). */
  private async loadAndOpen(
    map: mapboxgl.Map,
    gId: string,
    lng: number,
    lat: number
  ): Promise<void> {
    const model = await this.buildingModel.load(map, gId, lng, lat);
    // the user may have opened another building (or closed) mid-query
    if (this.stageStore.gId() !== String(gId) || !this.stageStore.isOpen())
      return;
    if (!model) {
      // a previous LIVE stage whose deferred dispose was cancelled by
      // cancelPendingClose must still be dissolved + disposed — otherwise it
      // leaks behind the map (close() is safe when nothing is open).
      this.stageController?.close();
      this.ngZone.run(() => {
        this.showToast('Building model unavailable — move closer and retry.');
        this.stageStore.reset();
      });
      return;
    }
    this.ngZone.run(() => {
      this.stageStore.setModel(model);
      // default floor: first plan floor WITH a camera, else the first plan
      // floor, else 1 — single source of truth for the whole stage open.
      this.applyDefaultFloor(gId);
    });
    const openStage = () => {
      if (this.stageStore.gId() !== String(gId)) return;
      this.ngZone.run(() => this.enterStage(model));
    };
    try {
      if (map.isMoving()) map.once('moveend', openStage);
      else openStage();
    } catch {
      openStage();
    }
  }

  /** Default-floor rule (legacy _bldpSync 2041-2047, single source of truth
   *  here in the shell): first plan floor (numeric ascending) WITH a camera,
   *  else the first plan floor, else 1. */
  private applyDefaultFloor(gId: string): void {
    // home-plans: a dummy tower's synthetic floors count here too (else it
    // always defaults to floor 1 instead of the first floor with a camera)
    const plans = this.cameraStore.getHomePlans(
      String(gId)
    ) as unknown as Record<string, MiniPlanElement[]>;
    const floorsList = plansFloors(plans);
    let target = 1;
    if (floorsList.length) {
      target = floorsList[0];
      for (const fl of floorsList) {
        if ((plans[String(fl)] || []).some((e) => e && e.type === 'camera')) {
          target = fl;
          break;
        }
      }
    }
    if (this.stageStore.floor() !== target) this.stageStore.setFloor(target);
  }

  /** Movement settled + model ready → dissolve into the stage. */
  private enterStage(model: BuildingModel): void {
    // the stage rAF loop + canvas handlers must not tick app-wide change
    // detection every frame — the open runs OUTSIDE the zone; a failed open
    // (WebGL/init) returns false and we fail SAFE back to the map: none of
    // the stage chrome below may land on a dead stage.
    const ok = this.ngZone.runOutsideAngular(
      () => this.stageController?.open(model) ?? false
    );
    if (!ok) return;
    this.screenEl()?.classList.add('stage-on'); // widgets slide out (v1079)
    // the template wrapper shares the .bld-3d-stage class with the controller's
    // inner host — the ported CSS gates opacity/pointer-events on `.open`
    this.stageHostRef?.nativeElement.classList.add('open');
    this.stageStore.markOpen();
    // v1091 drawer building mode — v1092 review fix: skip below 1100px
    // (the split-column stage layout is a wide design; the drawer would
    // overlap the panel on narrower windows)
    if (window.innerWidth >= 1100) this.drawerStore.enterStageMode();
    this.refreshHero();
  }

  /** Hero X → back to the map (controller runs the 0.32s dissolve + the
   *  deferred 450ms dispose with the reopen-cancel guard — v1093). */
  closeStage(): void {
    this.stageController?.close();
    this.onStageClosed();
  }

  /** Idempotent stage-exit cleanup (also the controller's onClosed hook). */
  private onStageClosed(): void {
    this.fv = null; // orphan guard: the floor view never outlives its stage
    this.liveCard?.close(); // stage exit closes the inline card (legacy)
    this.screenEl()?.classList.remove('stage-on');
    this.stageHostRef?.nativeElement.classList.remove('open');
    this.drawerStore.exitStageMode(); // restores the EXACT prior state (v1091)
    if (this.stageStore.isOpen()) this.stageStore.reset();
    this.cdRef.detectChanges();
  }

  /**
   * 2b: select a camera (gold everywhere via the store sync) and open the
   * inline live card above its stage dot (legacy `_bldpPlayCam` stage branch
   * → `_bldStagePlay`). Entry points: the canvas raycast tap (onCamTapped)
   * and any panel/drawer play wiring.
   */
  openStageCam(idx: number): void {
    this.stageStore.select(idx);
    const gId = this.stageStore.gId();
    if (!gId || !this.liveCard) return;
    const fl = this.stageStore.floor();
    // home-plans so a dummy tower's synthetic camera plays inline (its YouTube
    // rtsp routes the live card to an iframe — engine-blind)
    const els: PlanElement[] =
      this.cameraStore.getHomePlans(gId)[String(fl)] || [];
    const el = els[idx];
    if (!el || el.type !== 'camera') return;
    this.liveCard.openFor(
      {
        name: el.name,
        rtsp: typeof el.rtsp === 'string' ? el.rtsp : null,
      },
      // the CURRENT store floor — the deferred sync rebuild only closes the
      // card when its floor mismatches the new one (cross-floor play fix)
      fl,
      // re-resolved each frame — floor rebuilds swap the dot objects but the
      // camIdx lookup inside projectFloorDot always finds the current one
      () => this.stageController?.projectFloorDot(idx) ?? null
    );
  }

  /** Drawer stage-mode play (no index on the wire yet — panel wiring is the
   *  sibling 2b task): the selected camera plays if one is set. */
  onStagePlay(): void {
    const sel = this.stageStore.selIdx();
    if (sel != null) this.openStageCam(sel);
    else this.showToast('Pick a camera dot or row first.');
  }

  /** «Look inside» (F2 closed): opens the read-only interior floor view for
   *  the CURRENT stage floor (legacy map-main.js 2224–2242 — silent no-op
   *  without a model; the button only renders once the plan card exists). */
  onLookInside(): void {
    const model = this.stageStore.model();
    const gId = this.stageStore.gId();
    if (!model || !gId) return;
    // legacy parity (map-main.js 2230): opening deselects the camera —
    // the sel-keyed sync repaints the plan/panel/stage dots
    this.stageStore.select(null);
    // legacy _bldFloorViewOpen starts with close(true): a re-click during
    // the 380ms close fade must tear the fading instance down (ngIf keeps
    // a truthy→truthy component alive, swallowing the re-open otherwise)
    if (this.fv) {
      this.fv = null;
      this.cdRef.detectChanges();
    }
    this.fv = {
      gId: String(gId),
      name: model.name || '',
      floor: this.stageStore.floor(),
      model,
    };
  }

  /** «Look inside» overlay state — FloorViewOverlayComponent host. */
  fv: {
    gId: string;
    name: string;
    floor: number;
    model: BuildingModel;
  } | null = null;

  private screenEl(): HTMLElement | null {
    return document.querySelector('.map-screen');
  }

  /** Hero card: name + «N cameras · M floors» + height/footprint chips
   *  (legacy _bldStageOpen 3204-3220 + _bldpFootprintM2). */
  private refreshHero(): void {
    const model = this.stageStore.model();
    const gId = this.stageStore.gId();
    this.heroName = (model && model.name) || 'Building';
    let cams = 0;
    if (gId) {
      // home-plans so a dummy tower's synthetic cameras count too (matches the
      // FLOORS section, which also reads getHomePlans)
      const plans = this.cameraStore.getHomePlans(gId) as unknown as Record<
        string,
        MiniPlanElement[]
      >;
      for (const k of Object.keys(plans))
        for (const el of plans[k] || []) if (el && el.type === 'camera') cams++;
    }
    const fc = Math.max(1, (model && model.floorCount) || 1);
    this.heroSub =
      cams +
      (cams === 1 ? ' camera' : ' cameras') +
      ' · ' +
      fc +
      (fc === 1 ? ' floor' : ' floors');
    this.heroHeight = model ? model.maxH.toFixed(1) + ' m' : '—';
    const m2 = footprintM2(model);
    this.heroArea = (m2 ? m2.toLocaleString() : '—') + ' m²';
    // 2b: keep the panel's plan orientation on the live bearing until the
    // stage freezes the pose (the map no longer rotates once it's up)
    try {
      const b = this.controller?.mapInstance?.getBearing();
      if (typeof b === 'number' && isFinite(b)) this.stageBearing = b;
    } catch {
      /* map torn down mid-sync */
    }
    this.cdRef.detectChanges();
  }

  showToast(msg: string): void {
    this.toastMsg = msg;
    this.cdRef.detectChanges();
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastMsg = '';
      this.cdRef.detectChanges();
    }, 2600);
  }
}
