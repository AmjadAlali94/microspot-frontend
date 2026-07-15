// Boot + sign-in — Angular port of the legacy "System Ignition" experience
// (index.html shell-loader + scripts/router.js v1024/v1086): aurora field, six
// subsystem tiles igniting one by one with live engine readings, then the boot
// column collapses and a centred sign-in card rises.
import {
  Component,
  ElementRef,
  Injector,
  OnDestroy,
  OnInit,
  ViewChild,
  ViewEncapsulation,
} from '@angular/core';
import { FormGroup, Validators } from '@angular/forms';
import { BaseAuthComponent } from '../../core/base/base-auth.component';
import {
  AUTH_SESSION_KEY,
  isSignedIn,
  markSignedIn,
} from '../../services/auth.guard';
import { WarmupItem } from '../../services/boot-status.service';
import { APP_HOME_URL } from '../../../../config/app-home.token';
import { APP_BOOT_PRELOAD } from '../../../../config/app-preload.token';

type TileState = 'pending' | 'loading' | 'ok' | 'failed' | 'off';
type StatusKind = 'ok' | 'off' | 'warn';

interface BootTile {
  key: 'core' | 'db' | 'maps' | 'video' | 'ai' | 'ident';
  nameKey: string;
  icon: string;
  state: TileState;
  detail: string;
}

/** Legacy timing constants (router.js): per-tile dwell, minimum on-screen
 *  beat, and a hard cap so a stuck service never holds sign-in hostage. */
const DWELL_MS = 480;
const BOOT_MIN_MS = 3000;
const BOOT_CAP_MS = 20000;
/** AI models may still be warming — bounded re-poll budget for that tile. */
const AI_POLL_MS = 800;
const AI_BUDGET_MS = 6000;
/** Data preload must never hold the operator hostage (BOOT_CAP spirit) —
 *  every dataset promise self-resolves on failure, this is the last resort. */
const PRELOAD_CAP_MS = 30000;

@Component({
  selector: 'lib-boot-login',
  standalone: false,
  templateUrl: './boot-login.component.html',
  styleUrls: ['./boot-login.component.scss'],
  // legacy shell.css is screen-global by design — every rule below is scoped
  // under .auth-screen (no bare html/body selectors)
  encapsulation: ViewEncapsulation.None,
})
export class BootLoginComponent
  extends BaseAuthComponent
  implements OnInit, OnDestroy
{
  tiles: BootTile[] = [
    {
      key: 'core',
      nameKey: 'AUTH.TILE_CORE',
      icon: 'ti-cpu',
      state: 'pending',
      detail: '',
    },
    {
      key: 'db',
      nameKey: 'AUTH.TILE_DB',
      icon: 'ti-database',
      state: 'pending',
      detail: '',
    },
    {
      key: 'maps',
      nameKey: 'AUTH.TILE_MAPS',
      icon: 'ti-map-2',
      state: 'pending',
      detail: '',
    },
    {
      key: 'video',
      nameKey: 'AUTH.TILE_VIDEO',
      icon: 'ti-video',
      state: 'pending',
      detail: '',
    },
    {
      key: 'ai',
      nameKey: 'AUTH.TILE_AI',
      icon: 'ti-brain',
      state: 'pending',
      detail: '',
    },
    {
      key: 'ident',
      nameKey: 'AUTH.TILE_IDENT',
      icon: 'ti-fingerprint',
      state: 'pending',
      detail: '',
    },
  ];

  /** true once the story is told → boot column collapses, sign-in rises */
  ready = false;
  /** all tiles settled (drives the header dot) */
  settled = false;
  engineUp = false;
  statusKind: StatusKind = 'ok';
  headline = '';
  statusLine = '';
  progressPct = 0;

  formGroup!: FormGroup;
  errorKey = '';
  shake = false;

  @ViewChild('userInput') userInput?: ElementRef<HTMLInputElement>;

  private destroyed = false;
  private bootStartedAt = 0;

  /** Cross-tab sign-in: the operator launches several tabs at once — the
   *  moment ANOTHER tab signs in (shared localStorage flag), this tab leaves
   *  the sign-in screen for its own returnUrl. */
  private readonly onStorage = (ev: StorageEvent): void => {
    if (ev.key !== AUTH_SESSION_KEY || ev.newValue !== '1') return;
    this.ngZone.run(() => this.router.navigateByUrl(this.returnUrl()));
  };

  constructor(injector: Injector) {
    super(injector);
  }

  override ngOnInit(): void {
    super.ngOnInit();
    // Already signed in (any tab) → no boot replay, but STILL hold the door
    // until the app's data is ready (the loader contract) — a refresh used
    // to land on /map with an empty fleet still streaming in.
    if (isSignedIn()) {
      this.headline = this.getWordTranslate('AUTH.POWERING_ON');
      this.statusLine = this.getWordTranslate('AUTH.INITIALIZING');
      void this.awaitPreload().then(() => {
        if (!this.destroyed) this.router.navigateByUrl(this.returnUrl());
      });
      return;
    }
    window.addEventListener('storage', this.onStorage);
    this.formGroup = this.fb.group({
      username: ['', [Validators.required]],
      password: ['', [Validators.required]],
    });
    this.headline = this.getWordTranslate('AUTH.POWERING_ON');
    this.statusLine = this.getWordTranslate('AUTH.INITIALIZING');
    void this.runIgnition();
    this.startPreload();
  }

  // Warm the app's REAL data (DB-first datasets via the app-provided preload)
  // while the operator watches the ignition + signs in — so home opens hot.
  // Replaces the old static /geo prefetch, which warmed files the DB-first
  // services no longer read.
  private preloadP: Promise<unknown> | null = null;

  private startPreload(): void {
    if (!this.preloadP) {
      this.preloadP = this.injector
        .get(APP_BOOT_PRELOAD)()
        .catch(() => undefined);
    }
  }

  private awaitPreload(): Promise<unknown> {
    this.startPreload();
    return Promise.race([this.preloadP, this.sleep(PRELOAD_CAP_MS)]);
  }

  override ngOnDestroy(): void {
    this.destroyed = true;
    window.removeEventListener('storage', this.onStorage);
    super.ngOnDestroy();
  }

  // ── sign-in (client-side cosmetic gate, exactly like the legacy shell) ──
  signIn(): void {
    const username = String(this.formGroup.value.username || '').trim();
    const password = String(this.formGroup.value.password || '');
    if (username.toLowerCase() === 'amjad' && password === 'Amjad') {
      markSignedIn();
      this.errorKey = '';
      // preload started with the ignition — by now it is usually already
      // resolved and this navigates instantly; otherwise hold the door.
      this.statusLine = this.getWordTranslate('AUTH.INITIALIZING');
      this.cdRef.detectChanges();
      void this.awaitPreload().then(() => {
        if (!this.destroyed) this.router.navigateByUrl(this.returnUrl());
      });
      return;
    }
    this.errorKey = 'AUTH.WRONG_CREDENTIALS';
    this.formGroup.patchValue({ password: '' });
    // restart the shake animation (legacy reflow trick, Angular-flavoured)
    this.shake = false;
    this.cdRef.detectChanges();
    setTimeout(() => {
      if (this.destroyed) return;
      this.shake = true;
      this.cdRef.detectChanges();
    }, 10);
  }

  private returnUrl(): string {
    const url = this.route.snapshot.queryParamMap.get('returnUrl');
    return url && url.startsWith('/') && !url.startsWith('//')
      ? url
      : // each app's own home (two standalone apps share this boot screen):
        // map product → /map, dashboard app → /dashboard
        this.injector.get(APP_HOME_URL);
  }

  // ── the ignition sequence: one tile at a time, gated, live readings ──
  private async runIgnition(): Promise<void> {
    this.bootStartedAt = Date.now();
    this.engineUp = await this.bootStatus.discover();
    if (this.destroyed) return;

    for (const tile of this.tiles) {
      if (this.destroyed) return;
      const capped = Date.now() - this.bootStartedAt >= BOOT_CAP_MS;
      tile.state = 'loading';
      this.headline = this.getWordTranslate('AUTH.POWERING_ON_X').replace(
        '{{s}}',
        this.getWordTranslate(tile.nameKey)
      );
      this.cdRef.detectChanges();

      const startedAt = Date.now();
      const result = capped
        ? this.offlineResult(tile.key) // hard cap → force-settle instantly
        : await this.checkTile(tile.key);
      if (this.destroyed) return;
      tile.state = result.state;
      tile.detail = result.detail;
      this.progressPct = Math.round(
        (this.tiles.filter(
          (t) => t.state !== 'pending' && t.state !== 'loading'
        ).length /
          this.tiles.length) *
          100
      );
      this.cdRef.detectChanges();

      if (!capped)
        await this.sleep(Math.max(0, DWELL_MS - (Date.now() - startedAt)));
    }
    if (this.destroyed) return;

    this.settled = true;
    this.statusKind = !this.engineUp
      ? 'off'
      : this.tiles.some((t) => t.state === 'failed')
      ? 'warn'
      : 'ok';
    this.headline = this.getWordTranslate(
      this.statusKind === 'ok'
        ? 'AUTH.ALL_ONLINE'
        : this.statusKind === 'off'
        ? 'COMMON.ENGINE_OFFLINE'
        : 'AUTH.ATTENTION'
    );
    this.cdRef.detectChanges();

    // minimum on-screen beat — cached loads finish in a blink (legacy v1021)
    const elapsed = Date.now() - this.bootStartedAt;
    if (elapsed < BOOT_MIN_MS) await this.sleep(BOOT_MIN_MS - elapsed);
    if (this.destroyed) return;

    this.statusLine = this.getWordTranslate('AUTH.ALL_READY');
    this.ready = true;
    this.cdRef.detectChanges();
    setTimeout(() => {
      try {
        this.userInput?.nativeElement.focus();
      } catch {
        /* focus is best-effort */
      }
    }, 350);
  }

  /** One tile's real reading. Engine unreachable → settle amber "Not running"
   *  without blocking (Maps has no engine dependency and stays green). */
  private async checkTile(
    key: BootTile['key']
  ): Promise<{ state: TileState; detail: string }> {
    if (!this.engineUp && key !== 'maps') return this.offlineResult(key);

    switch (key) {
      case 'core': {
        const [warmup, config, cams] = await Promise.all([
          this.bootStatus.warmup(),
          this.bootStatus.config(),
          this.bootStatus.camerasState(),
        ]);
        const n = Object.keys(cams?.cameras || {}).length;
        return {
          state: warmup && config ? 'ok' : 'failed',
          detail: this.readout('AUTH.N_CAMERAS', { n }),
        };
      }
      case 'db': {
        const [reg, rec] = await Promise.all([
          this.bootStatus.registryStats(),
          this.bootStatus.recordingsStats(),
        ]);
        const entities = reg?.entities || {};
        return {
          state: reg && rec ? 'ok' : 'failed',
          detail: this.readout('AUTH.RECORDS_MB', {
            n: (entities.person || 0) + (entities.vehicle || 0),
            m: rec?.mb || 0,
          }),
        };
      }
      case 'maps': {
        // the app itself booted (we are rendering) — no engine dependency
        const cams = this.engineUp
          ? await this.bootStatus.camerasState()
          : null;
        const n = Object.keys(cams?.cameras || {}).length;
        return {
          state: 'ok',
          detail: cams
            ? this.readout('AUTH.N_POSITIONS', { n })
            : this.getWordTranslate('AUTH.READY'),
        };
      }
      case 'video': {
        const [status, rec] = await Promise.all([
          this.bootStatus.engineStatus(),
          this.bootStatus.recordingsStats(),
        ]);
        const streams = (status?.workers || []).filter((w) => w.alive).length;
        return {
          state: status && rec ? 'ok' : 'failed',
          detail: this.readout('AUTH.STREAMS_CLIPS', {
            n: streams,
            m: rec?.clips || 0,
          }),
        };
      }
      case 'ai': {
        // models may still be warming — bounded re-poll, never blocks sign-in
        const budgetEnd = Math.min(
          Date.now() + AI_BUDGET_MS,
          this.bootStartedAt + BOOT_CAP_MS
        );
        let items: WarmupItem[] = (await this.bootStatus.warmup())?.items || [];
        while (
          items.some((i) => i.state === 'loading' || i.state === 'pending') &&
          Date.now() < budgetEnd &&
          !this.destroyed
        ) {
          await this.sleep(AI_POLL_MS);
          items = (await this.bootStatus.warmup(true))?.items || items;
        }
        if (!items.length) {
          return {
            state: 'failed',
            detail: this.getWordTranslate('AUTH.LOADING_MODELS'),
          };
        }
        const readyCount = items.filter((i) => i.state === 'ok').length;
        return {
          state: items.some((i) => i.state === 'failed') ? 'failed' : 'ok',
          detail: this.readout('AUTH.MODELS_READY', {
            n: readyCount,
            m: items.length,
          }),
        };
      }
      case 'ident': {
        const reg = await this.bootStatus.registryStats();
        return {
          state: reg ? 'ok' : 'failed',
          detail: this.readout('AUTH.PEOPLE_TRACKED', {
            n: reg?.entities?.person || 0,
          }),
        };
      }
      default:
        return this.offlineResult(key);
    }
  }

  private offlineResult(key: BootTile['key']): {
    state: TileState;
    detail: string;
  } {
    return key === 'maps'
      ? { state: 'ok', detail: this.getWordTranslate('AUTH.READY') }
      : { state: 'off', detail: '' };
  }

  /** getWordTranslate is key-only — {{n}}/{{m}} are replaced by hand. */
  private readout(key: string, vars: { n?: number; m?: number }): string {
    return this.getWordTranslate(key)
      .replace('{{n}}', String(vars.n ?? 0))
      .replace('{{m}}', String(vars.m ?? 0));
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
