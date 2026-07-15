// Unified dashboard surface — legacy #dashboard-view parity (screenshots
// 2026-07-13): a live Mapbox backdrop with a frosted 44px topbar (back ·
// Dashboard — <Category> · edits chip · Save to file / Download data (ZIP) /
// Reset), a floating glass CATEGORIES sidebar (Devices / Database / Map Data
// with dot + count per category, collapsible) and a transparent pane whose
// category screens float as glass drawers over the map.
import {
  AfterViewInit,
  Component,
  ElementRef,
  Injector,
  OnDestroy,
  ViewChild,
  ViewEncapsulation,
} from '@angular/core';
import { NavigationEnd } from '@angular/router';
import { Subscription } from 'rxjs';
import { BaseComponent } from '../../../../base/base.component';
import { clearSignedIn } from '../../../auth/services/auth.guard';
import { installRafShim, uninstallRafShim } from '../../../../utils/raf-shim';
import { API_SERVICE_CONFIG } from '../../../shared-module/services/http-services/api-service.service';
import { CameraStoreService } from '../../../shared-module/services/camera-store.service';
import { FakeCameraService } from '../../../shared-module/services/fake-camera.service';
import {
  DASH_CATS,
  DASH_GROUP_LABEL_KEYS,
  DashCat,
  dashCatByKey,
} from '../../core/dash-cats';
import { DashBackdropController } from '../../core/dash-backdrop.controller';
import { DashDataService } from '../../services/dash-data.service';
import { DashBackdropService } from '../../services/dash-backdrop.service';
import { DashShellService } from '../../services/dash-shell.service';

interface SbRow {
  sectionKey?: string;
  cat?: DashCat;
}

declare global {
  interface Window {
    JSZip?: new () => {
      file(name: string, content: string): void;
      generateAsync(opts: object): Promise<Blob>;
    };
  }
}

@Component({
  selector: 'lib-dashboard-shell',
  standalone: false,
  templateUrl: './dashboard-shell.component.html',
  styleUrls: ['./dashboard-shell.component.scss'],
  // legacy dashboard.css is screen-global by design — every rule is scoped
  // under the .dash-screen root class (same pattern as detection-log)
  encapsulation: ViewEncapsulation.None,
})
export class DashboardShellComponent
  extends BaseComponent
  implements AfterViewInit, OnDestroy
{
  @ViewChild('backdropHost') backdropHost!: ElementRef<HTMLElement>;

  readonly sbRows: SbRow[] = [];
  currentCat: DashCat | null = null;
  saveState: '' | 'saving' | 'saved' = '';
  zipState: '' | 'zipping' | 'done' = '';
  private camCount: number | null = null;

  dash: DashDataService;
  shell: DashShellService;
  private backdrop: DashBackdropService;
  private cameraStore: CameraStoreService;
  private fakeCams!: FakeCameraService;
  private ctrl: DashBackdropController | null = null;
  private navSub: Subscription;
  private countsCache: {
    tick: number;
    cam: number | null;
    fake: number | null;
    map: Record<string, string>;
  } | null = null;

  constructor(injector: Injector) {
    super(injector);
    this.dash = injector.get(DashDataService);
    this.shell = injector.get(DashShellService);
    this.backdrop = injector.get(DashBackdropService);
    this.cameraStore = injector.get(CameraStoreService);
    this.fakeCams = injector.get(FakeCameraService);
    this.fakeCams.loadCount();

    // sidebar rows: a section header whenever the group changes (legacy
    // renderDashSidebar iterates DASH_CATS in order)
    let group = '';
    for (const c of DASH_CATS) {
      if (c.group !== group) {
        group = c.group;
        this.sbRows.push({ sectionKey: DASH_GROUP_LABEL_KEYS[c.group] });
      }
      this.sbRows.push({ cat: c });
    }

    this.applyUrl(this.router.url);
    this.navSub = this.router.events.subscribe((e) => {
      if (e instanceof NavigationEnd)
        this.applyUrl(e.urlAfterRedirects || e.url);
    });

    // datasets for the counts (legacy loads everything at boot); the camera
    // store count lands async like the legacy device count
    this.dash.loadCore();
    void this.cameraStore.boot().then(() => {
      this.camCount = this.cameraStore.list().length;
      this.cdRef.detectChanges();
    });
  }

  ngAfterViewInit(): void {
    const cfg = this.injector.get(API_SERVICE_CONFIG) as {
      MapBoxToken?: string;
      MapBoxStyle?: string;
    };
    this.ngZone.runOutsideAngular(() => {
      installRafShim(); // hidden-tab keepalive (map screen precedent)
      this.ctrl = new DashBackdropController();
      this.ctrl.init(
        this.backdropHost.nativeElement,
        cfg.MapBoxToken || '',
        cfg.MapBoxStyle || ''
      );
      this.backdrop.register(this.ctrl);
      // first padding pass once the drawer has rendered
      setTimeout(() => this.backdrop.updatePadding(), 400);
    });
  }

  override ngOnDestroy(): void {
    this.navSub.unsubscribe();
    this.backdrop.register(null);
    this.ctrl?.destroy();
    this.ctrl = null;
    uninstallRafShim();
    super.ngOnDestroy();
  }

  private applyUrl(url: string): void {
    const segs = (url || '').split('?')[0].split('/').filter(Boolean);
    const i = segs.indexOf('dashboard');
    const key = i >= 0 && segs[i + 1] ? segs[i + 1] : 'buildings';
    this.currentCat = dashCatByKey(key) || null;
  }

  go(cat: DashCat): void {
    void this.router.navigateByUrl('/dashboard/' + cat.key);
  }

  goHome(): void {
    void this.router.navigateByUrl('/dashboard');
  }

  toggleSb(): void {
    this.shell.toggle();
  }

  /** sidebar count (legacy: live sums; People/Recordings async-blank). */
  countLabel(cat: DashCat): string {
    const t = this.dash.tick();
    const fake = this.fakeCams.count();
    if (
      !this.countsCache ||
      this.countsCache.tick !== t ||
      this.countsCache.cam !== this.camCount ||
      this.countsCache.fake !== fake
    ) {
      const map: Record<string, string> = {};
      for (const c of DASH_CATS) {
        let n: number | null = null;
        if (c.key === 'cameras') n = this.camCount;
        else if (c.key === 'fake-cameras') n = fake;
        else if (c.key === 'buildings') n = this.dash.countBuildings();
        else if (c.key === 'roads') n = this.dash.countRoads();
        else if (c.catIdx != null) n = this.dash.countOutdoor(c.catIdx);
        map[c.key] = n == null ? '' : n.toLocaleString();
      }
      this.countsCache = { tick: t, cam: this.camCount, fake, map };
    }
    return this.countsCache.map[cat.key] ?? '';
  }

  // ── topbar actions (legacy saveToFile / downloadDataFiles / resetAllEdits) ──

  async saveToFile(): Promise<void> {
    if (this.saveState) return;
    this.saveState = 'saving';
    this.cdRef.detectChanges();
    try {
      this.downloadText(
        'buildings-by-area.json',
        await this.datasetText('buildings')
      );
      this.downloadText('roads-by-area.json', await this.datasetText('roads'));
      this.downloadText(
        'outdoor-by-area.json',
        await this.datasetText('outdoor')
      );
      this.saveState = 'saved';
    } catch {
      this.saveState = '';
    }
    this.cdRef.detectChanges();
    setTimeout(() => {
      this.saveState = '';
      this.cdRef.detectChanges();
    }, 1600);
  }

  async downloadZip(): Promise<void> {
    if (this.zipState) return;
    this.zipState = 'zipping';
    this.cdRef.detectChanges();
    try {
      await this.loadJsZip();
      const JSZipCtor = window.JSZip;
      if (!JSZipCtor) throw new Error('jszip unavailable');
      const zip = new JSZipCtor();
      zip.file(
        'geo/buildings-by-area.json',
        await this.datasetText('buildings')
      );
      zip.file('geo/roads-by-area.json', await this.datasetText('roads'));
      zip.file('geo/outdoor-by-area.json', await this.datasetText('outdoor'));
      // legacy: every microspot_* localStorage key + bldHeightPatches
      const store: Record<string, string> = {};
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i) || '';
          if (k.startsWith('microspot_') || k === 'bldHeightPatches')
            store[k] = localStorage.getItem(k) || '';
        }
      } catch {
        /* storage unavailable */
      }
      zip.file('editor-storage.json', JSON.stringify(store, null, 2));
      const blob = await zip.generateAsync({
        type: 'blob',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });
      this.downloadBlob(
        'microspot-data-' + new Date().toISOString().slice(0, 10) + '.zip',
        blob
      );
      this.zipState = 'done';
    } catch {
      this.zipState = '';
    }
    this.cdRef.detectChanges();
    setTimeout(() => {
      this.zipState = '';
      this.cdRef.detectChanges();
    }, 2200);
  }

  resetAll(): void {
    const n = this.dash.editsCount();
    if (!n) {
      alert(this.t('DASHBOARD.NO_EDITS'));
      return;
    }
    if (!confirm(this.t('DASHBOARD.CONFIRM_RESET').replace('{{n}}', String(n))))
      return;
    if (this.dash.dbMode()) {
      // phase 2: server-side factory reset — reseeds the pristine datasets
      void this.dash.dbReset();
      return;
    }
    this.dash.resetAllEdits();
  }

  /** dataset text for the export flows — the DB is the source of truth in
   *  phase 2; static files remain the offline fallback. */
  private async datasetText(
    kind: 'buildings' | 'roads' | 'outdoor'
  ): Promise<string> {
    if (this.dash.dbMode()) {
      const url =
        kind === 'buildings'
          ? '/api/v1/geo/buildings-dataset'
          : kind === 'roads'
          ? '/api/v1/geo/roads-index'
          : '/geo/outdoor-by-area.json'; // outdoor dataset endpoint: next pass
      try {
        const r = await fetch(url);
        if (r.ok) return await r.text();
      } catch {
        /* fall through to the local bake */
      }
    }
    return this.dash.bakeDatasetJson(kind);
  }

  signOut(): void {
    // clears the shared localStorage flag — other tabs of THIS app bounce to
    // sign-in on their next guarded navigation (same behaviour as the map app)
    clearSignedIn();
    void this.router.navigateByUrl('/');
  }

  private t(key: string): string {
    return this.translateService.instant(key) as string;
  }

  private jszipP: Promise<void> | null = null;
  private loadJsZip(): Promise<void> {
    if (window.JSZip) return Promise.resolve();
    if (!this.jszipP) {
      this.jszipP = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = '/vendor/jszip.min.js';
        s.onload = () => resolve();
        s.onerror = () => reject(new Error('jszip load failed'));
        document.head.appendChild(s);
      });
    }
    return this.jszipP;
  }

  private downloadText(name: string, text: string): void {
    this.downloadBlob(name, new Blob([text], { type: 'application/json' }));
  }

  private downloadBlob(name: string, blob: Blob): void {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
}
