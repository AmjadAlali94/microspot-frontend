import {
  Component,
  Injector,
  OnDestroy,
  OnInit,
  ViewChild,
  ViewEncapsulation,
} from '@angular/core';
import { BaseComponent } from '../../../../base/base.component';
import { CameraStoreService } from '../../../shared-module/services/camera-store.service';
import { GeoDatasetsService } from '../../../shared-module/services/geo-datasets.service';
import { DrawerSaveValues, CameraRecord } from '../../core/models/camera.model';
import { BuildingLite } from '../../core/models/camera.model';
import { LocationPickComponent } from '../location-pick/location-pick.component';

export type WizardEnv = '' | 'indoor' | 'roads';

interface PlacedRoad {
  rId: string | null;
  lng: number;
  lat: number;
  areaCode: string;
  roadName: string;
}

/** Drawer seed — mirrors the legacy _openRoadCamWizard(cam) argument. */
export interface DrawerSeed {
  name: string;
  rotation: number;
  fov: number;
  fovV: number;
  range: number;
  tilt: number;
  ai: CameraRecord['ai'];
  rtsp: string;
  codec: string;
  contextName: string; // road name / building label on the ctx chip
  contextSub: string;
}

@Component({
  selector: 'lib-camera-wizard',
  standalone: false,
  templateUrl: './camera-wizard.component.html',
  styleUrls: ['./camera-wizard.component.scss'],
  encapsulation: ViewEncapsulation.None,
})
export class CameraWizardComponent
  extends BaseComponent
  implements OnInit, OnDestroy
{
  store: CameraStoreService;
  geo: GeoDatasetsService;

  env: WizardEnv = '';
  step = 0; // 0 = mode pick, 1 = location pick

  drawerOpen = false;
  drawerMode: 'road-new' | 'road-edit' = 'road-new';
  drawerSeed: DrawerSeed | null = null;
  private placed: PlacedRoad | null = null;
  private editingCid: string | null = null;

  @ViewChild(LocationPickComponent) locationPick?: LocationPickComponent;

  constructor(injector: Injector) {
    super(injector);
    this.store = injector.get(CameraStoreService);
    this.geo = injector.get(GeoDatasetsService);
  }

  override ngOnInit(): void {
    super.ngOnInit();
    void this.store.boot(); // server-wins pull (retries while the engine boots)
  }

  /** Legacy #addcam-sub subtitle arrays (env-dependent). */
  get subtitle(): string {
    const roads = [
      'CAMERA_WIZARD.SUBTITLE_PICK_TYPE',
      'CAMERA_WIZARD.SUBTITLE_PICK_LOCATION',
      'CAMERA_WIZARD.SUBTITLE_PLACE_CAMERA',
      'CAMERA_WIZARD.SUBTITLE_PLACE_CAMERA',
    ];
    const indoor = [
      'CAMERA_WIZARD.SUBTITLE_PICK_TYPE',
      'CAMERA_WIZARD.SUBTITLE_PICK_BUILDING',
      'CAMERA_WIZARD.SUBTITLE_PICK_FLOOR',
      'CAMERA_WIZARD.SUBTITLE_PLACE_CAMERA',
    ];
    const key = (this.env === 'roads' ? roads : indoor)[this.step];
    return key ? this.getWordTranslate(key) : '';
  }

  back(): void {
    void this.router.navigate(['/']);
  }

  onModePicked(env: 'indoor' | 'roads'): void {
    this.env = env;
    this.step = 1;
    // location-pick enters the right mode itself via the [env] input
  }

  /* ── road flow: placement → drawer → save ── */

  onRoadPlaced(p: { rId: string | null; lng: number; lat: number }): void {
    const rId = p.rId != null ? String(p.rId) : null;
    this.placed = {
      rId,
      lng: +p.lng.toFixed(6),
      lat: +p.lat.toFixed(6),
      areaCode: rId ? this.geo.roadAreaCode(rId) : '',
      roadName: rId ? this.geo.roadName(rId) : '',
    };
    this.editingCid = null;
    this.drawerMode = 'road-new';
    this.drawerSeed = {
      name: '',
      rotation: 0,
      fov: 90,
      fovV: 60,
      range: 12,
      tilt: 0,
      ai: null,
      rtsp: '',
      codec: '',
      contextName: this.placed.roadName || 'Road #' + (rId || '?'),
      contextSub: this.placed.areaCode
        ? this.geo.areaLabel(this.placed.areaCode)
        : 'Road camera',
    };
    this.drawerOpen = true;
  }

  /** Marker drag while the drawer is open — keep the pending position fresh.
      The drag may land on a DIFFERENT corridor: adopt the re-resolved rId too
      (legacy parity, add-camera.js:534 — only rId updates, not area/name). */
  onRoadMoved(p: { rId: string | null; lng: number; lat: number }): void {
    if (this.placed) {
      this.placed.rId = p.rId;
      this.placed.lng = +p.lng.toFixed(6);
      this.placed.lat = +p.lat.toFixed(6);
    }
  }

  /** Live slider → coverage-cone bridge (legacy _roadConeLiveUpdate). */
  onPtzChanged(v: { rotation: number; fov: number; range: number }): void {
    this.locationPick?.updateCone(v.rotation, v.fov, v.range);
  }

  onDrawerSaved(vals: DrawerSaveValues): void {
    if (this.drawerMode === 'road-edit' && this.editingCid) {
      const ok = this.store.updateRoadCamera(this.editingCid, vals);
      if (!ok) {
        alert('Saving the camera failed — please try again.');
        return;
      }
    } else {
      if (!this.placed) {
        this.drawerOpen = false;
        return;
      }
      const ok = this.store.saveRoadCamera(this.placed, vals);
      if (!ok) {
        // v1011 rule: a failed save must NOT tear down the placement
        alert(
          'Saving the camera failed — your placement is kept, please try again.'
        );
        return;
      }
    }
    this.drawerOpen = false;
    this.clearPlacement();
    this.toast('✓ Camera saved', true);
    this.env = '';
    this.step = 0; // back to the mode pick (no cameras table exists yet to land on)
  }

  /** indoor confirm → the plan editor IS the floor-placement surface
   *  (deviation #13 closed). Without a cached 3D model the editor route
   *  shows its honest open-from-the-map guidance (G3). */
  onIndoorConfirmed(b: BuildingLite): void {
    void this.router.navigateByUrl('/map/plan-editor/' + b.gId);
  }

  onDrawerCancelled(): void {
    this.drawerOpen = false;
    // D2 centralized teardown: legacy left the marker + cone + pending record
    // behind on cancel — everything clears here.
    this.clearPlacement();
  }

  private clearPlacement(): void {
    this.placed = null;
    this.editingCid = null;
    this.drawerSeed = null;
    this.locationPick?.clearPlacement();
  }

  /** Legacy _camToast — but layered ABOVE the drawer (D9). */
  toast(msg: string, ok: boolean): void {
    const t = document.createElement('div');
    t.textContent = msg;
    t.style.cssText =
      'position:fixed;bottom:26px;left:50%;transform:translateX(-50%);' +
      'z-index:100001;padding:11px 18px;border-radius:10px;font-size:13px;font-weight:600;' +
      'font-family:DM Sans,IBM Plex Sans Arabic,system-ui,sans-serif;color:#fff;' +
      'background:' +
      (ok ? 'rgba(24,110,62,0.95)' : 'rgba(150,30,60,0.95)') +
      ';' +
      'box-shadow:0 8px 30px rgba(0,0,0,0.45)';
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2600);
  }

  override ngOnDestroy(): void {
    // children destroy their own map/preview resources; nothing global leaks
    super.ngOnDestroy();
  }
}
