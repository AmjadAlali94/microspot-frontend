// Unified dashboard surface — legacy #dashboard-view parity (screenshots
// 2026-07-13): a live Mapbox backdrop with a frosted 44px topbar (back ·
// Dashboard — <Category> · edits chip · Save to file / Download data (ZIP) /
// Reset), a floating glass CATEGORIES sidebar (Devices / Database / Map Data
// with dot + count per category, collapsible) and a transparent pane whose
// category screens float as glass drawers over the map.
import {
  AfterViewInit,
  Component,
  effect,
  ElementRef,
  HostListener,
  Injector,
  OnDestroy,
  ViewChild,
  ViewEncapsulation,
} from '@angular/core';
import { NavigationEnd } from '@angular/router';
import { Subscription } from 'rxjs';
import { BaseComponent } from '../../../../base/base.component';
import { clearSignedIn } from '../../../auth/services/auth.guard';
import { LanguageService } from '../../../i18n/language.service';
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
import { GeoIndexService } from '../../../map/services/geo-index.service';
import { DashPendingService } from '../../services/dash-pending.service';
import { DashThemeTunerComponent } from '../dash-theme-tuner/dash-theme-tuner.component';
import { DashShellService } from '../../services/dash-shell.service';

interface SbRow {
  sectionKey?: string;
  cat?: DashCat;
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
  /** staged-save review dialog (the topbar Save button) */
  reviewOpen = false;
  /** TEMPORARY theme tuner panel (Amjad 2026-07-16) */
  tunerOpen = false;
  private camCount: number | null = null;
  private areasCount: number | null = null;

  // account menu (language / sign out) — Amjad 2026-07-16; theme postponed.
  // Sign-in is the deliberate client-side gate (user «Amjad»); the display
  // name is presentational until real accounts exist.
  readonly userName = 'Amjad Alali';
  readonly userInitials = 'AA';
  acctOpen = false;

  dash: DashDataService;
  shell: DashShellService;
  language: LanguageService;
  pending: DashPendingService;
  private backdrop: DashBackdropService;
  private cameraStore: CameraStoreService;
  private fakeCams!: FakeCameraService;
  private geoIndex: GeoIndexService;
  private ctrl: DashBackdropController | null = null;
  private navSub: Subscription;
  private countsCache: {
    tick: number;
    cam: number | null;
    fake: number | null;
    areas: number | null;
    map: Record<string, string>;
  } | null = null;

  constructor(injector: Injector) {
    super(injector);
    this.dash = injector.get(DashDataService);
    this.shell = injector.get(DashShellService);
    this.language = injector.get(LanguageService);
    this.pending = injector.get(DashPendingService);
    this.backdrop = injector.get(DashBackdropService);
    this.cameraStore = injector.get(CameraStoreService);
    this.fakeCams = injector.get(FakeCameraService);
    this.geoIndex = injector.get(GeoIndexService);
    this.fakeCams.loadCount();
    // TEMPORARY: re-apply any saved theme-tuner experiment
    DashThemeTunerComponent.applySaved();
    // areas count = the communities the Areas tab lists (async like cameras)
    void this.geoIndex.load().then(() => {
      this.areasCount = this.geoIndex.features.length;
      this.cdRef.detectChanges();
    });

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

    // sidebar open/close changes the available width — re-cap the drag width
    // (covers BOTH toggle paths: the sidebar collapse button and each table's
    // expand button, which flip the same shell signal). Deferred so the
    // sb-hidden class is on the DOM before we measure.
    effect(() => {
      this.shell.sbHidden();
      setTimeout(() => this.clampPanelWidth(), 0);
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
      setTimeout(() => this.buildLiquidMaps(), 700);
      window.addEventListener('ms-liquid-rebuild', this.onLiquidRebuild);
    });
  }

  private onLiquidRebuild = (): void => {
    this.buildLiquidMaps();
  };

  /** liquid-glass displacement maps (Amjad 2026-07-17 v2): one map PER
   *  chrome surface, generated at ITS pixel size and corner radius, with a
   *  thin rim band hugging the border (like the Control-Center pills) —
   *  the stretched generic map diluted the effect over big surfaces. */
  private buildLiquidMaps(): void {
    const surfaces: [string, string][] = [
      ['.dash-topbar', 'tb'],
      ['.dash-sidebar', 'sb'],
      ['.dash-split-left', 'card'],
    ];
    for (const [sel, suffix] of surfaces) {
      try {
        const el = document.querySelector<HTMLElement>('.dash-screen ' + sel);
        const img = document.getElementById('ms-liquid-map-' + suffix);
        if (!el || !img) continue;
        const w = Math.round(el.clientWidth);
        const h = Math.round(el.clientHeight);
        if (w < 8 || h < 8) continue;
        const rad = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
        const rootCs = getComputedStyle(document.documentElement);
        const depth =
          parseFloat(rootCs.getPropertyValue('--tune-glass-depth')) || 16;
        const splay = Math.min(
          Math.max(
            parseFloat(rootCs.getPropertyValue('--tune-glass-splay')) || 0,
            0
          ),
          100
        );
        const exp = 2 - 1.4 * (splay / 100);
        img.setAttribute('href', this.rimMap(w, h, rad, depth, exp));
      } catch {
        /* that surface stays inert */
      }
    }
  }

  /** rounded-rect rim displacement map (signed-distance normals): neutral
   *  centre, a 16px band at the border where R/G push the sampling OUTWARD
   *  along the edge normal — the backdrop compresses into the rim exactly
   *  like a thick glass edge, corners included. 128 = no shift. */
  private rimMap(w: number, h: number, rad: number, rim = 16, exp = 2): string {
    const RIM = rim;
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d');
    if (!ctx) return '';
    const img = ctx.createImageData(w, h);
    const d = img.data;
    const hw = w / 2;
    const hh = h / 2;
    const r = Math.min(rad, hw, hh);
    const sdf = (x: number, y: number): number => {
      const qx = Math.abs(x - hw) - (hw - r);
      const qy = Math.abs(y - hh) - (hh - r);
      const ax = Math.max(qx, 0);
      const ay = Math.max(qy, 0);
      return Math.hypot(ax, ay) + Math.min(Math.max(qx, qy), 0) - r;
    };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const px = x + 0.5;
        const py = y + 0.5;
        const t = -sdf(px, py); // depth inside from the border
        let nx = 0;
        let ny = 0;
        if (t >= 0 && t < RIM) {
          const gx = sdf(px + 1, py) - sdf(px - 1, py);
          const gy = sdf(px, py + 1) - sdf(px, py - 1);
          const len = Math.hypot(gx, gy) || 1;
          const fall = 1 - t / RIM; // strongest right at the border
          const k = Math.pow(fall, exp); // lens ease-in (Splay flattens it)
          nx = (gx / len) * k;
          ny = (gy / len) * k;
        }
        d[i] = 128 + Math.round(nx * 127);
        d[i + 1] = 128 + Math.round(ny * 127);
        d[i + 2] = 0;
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return cv.toDataURL('image/png');
  }

  override ngOnDestroy(): void {
    window.removeEventListener('ms-liquid-rebuild', this.onLiquidRebuild);
    if (this.winResizeTimer) clearTimeout(this.winResizeTimer);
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

  toggleSb(): void {
    this.shell.toggle(); // the sbHidden effect re-caps the drag width
  }

  // ── account menu ────────────────────────────────────────────────────────────
  toggleAcct(ev: Event): void {
    ev.stopPropagation();
    this.acctOpen = !this.acctOpen;
  }

  /** click anywhere outside the account popover closes it. */
  @HostListener('document:click', ['$event'])
  private onDocClick(ev: Event): void {
    if (!this.acctOpen) return;
    if ((ev.target as HTMLElement | null)?.closest('.dash-acct')) return;
    this.acctOpen = false;
    this.cdRef.detectChanges();
  }

  // the width the user actually dragged to (their INTENT) vs the last value we
  // applied — separating them lets the card GROW BACK toward the intent when
  // the window widens again, instead of staying stuck at a shrunk width.
  private desiredPanelW: number | null = null;
  private lastAppliedPanelW: number | null = null;
  private winResizeTimer: ReturnType<typeof setTimeout> | null = null;

  /** Window resize: freeze the card/divider transitions for the burst so the
   *  grip tracks the instantly-capped card edge (the sidebar toggle path calls
   *  clampPanelWidth directly and keeps its animation). */
  @HostListener('window:resize')
  private onWindowResize(): void {
    const screen = document.querySelector('.dash-screen') as HTMLElement | null;
    if (screen) {
      screen.classList.add('dash-win-resizing');
      if (this.winResizeTimer) clearTimeout(this.winResizeTimer);
      this.winResizeTimer = setTimeout(() => {
        screen.classList.remove('dash-win-resizing');
        this.buildLiquidMaps();
      }, 160);
    }
    this.clampPanelWidth();
  }

  /** Fit a dragged card width (--dash-panel-w px) to the available space so the
   *  8px right margin holds and the divider stays glued, WITHOUT losing the
   *  user's intended width: narrowing shrinks it, widening grows it back up to
   *  the intent. Unset --dash-panel-w = the CSS percentage default (already
   *  responsive), so nothing to do. */
  private clampPanelWidth(): void {
    const main = document.querySelector(
      '.dash-screen .dash-main'
    ) as HTMLElement | null;
    const pane = document.querySelector(
      '.dash-screen .dash-pane'
    ) as HTMLElement | null;
    if (!main || !pane) return;
    const raw = main.style.getPropertyValue('--dash-panel-w');
    if (!raw) {
      this.desiredPanelW = null;
      this.lastAppliedPanelW = null;
      return;
    }
    const px = parseFloat(raw);
    if (isNaN(px)) return;
    // a value we did NOT set (i.e. a fresh drag) becomes the new intent
    if (
      this.lastAppliedPanelW == null ||
      Math.abs(px - this.lastAppliedPanelW) > 0.5
    ) {
      this.desiredPanelW = px;
    }
    const sidebar = main.classList.contains('sb-hidden') ? 0 : 248;
    const avail = Math.max(
      0,
      pane.getBoundingClientRect().width - 16 - sidebar
    );
    const effective = Math.round(Math.min(this.desiredPanelW ?? px, avail));
    if (effective !== Math.round(px)) {
      main.style.setProperty('--dash-panel-w', effective + 'px');
      this.backdrop.updatePadding(true);
    }
    this.lastAppliedPanelW = effective;
  }

  /** sidebar count (legacy: live sums; People/Recordings async-blank). */
  countLabel(cat: DashCat): string {
    const t = this.dash.tick();
    const fake = this.fakeCams.count();
    if (
      !this.countsCache ||
      this.countsCache.tick !== t ||
      this.countsCache.cam !== this.camCount ||
      this.countsCache.areas !== this.areasCount ||
      this.countsCache.fake !== fake
    ) {
      const map: Record<string, string> = {};
      for (const c of DASH_CATS) {
        let n: number | null = null;
        if (c.key === 'cameras') n = this.camCount;
        else if (c.key === 'areas') n = this.areasCount;
        else if (c.key === 'fake-cameras') n = fake;
        else if (c.key === 'buildings') n = this.dash.countBuildings();
        else if (c.key === 'roads') n = this.dash.countRoads();
        else if (c.catIdx != null) n = this.dash.countOutdoor(c.catIdx);
        map[c.key] = n == null ? '' : n.toLocaleString();
      }
      this.countsCache = {
        tick: t,
        cam: this.camCount,
        fake,
        areas: this.areasCount,
        map,
      };
    }
    return this.countsCache.map[cat.key] ?? '';
  }

  signOut(): void {
    // clears the shared localStorage flag — other tabs of THIS app bounce to
    // sign-in on their next guarded navigation (same behaviour as the map app)
    clearSignedIn();
    void this.router.navigateByUrl('/');
  }
}
