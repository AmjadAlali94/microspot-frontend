import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  SimpleChanges,
  ViewChild,
  ViewEncapsulation,
} from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { TranslateService } from '@ngx-translate/core';
import {
  AiSliderDef,
  CAM_AI_SLIDERS,
  CAM_AI_VCLASSES,
  CameraAi,
  DrawerSaveValues,
  seedCameraAi,
} from '../../core/models/camera.model';
import {
  PreviewHandle,
  ProbeVerdict,
  StreamProbeService,
} from '../../../shared-module/services/stream-probe.service';
import { DrawerSeed } from '../camera-wizard/camera-wizard.component';

const PTZ_NS = 'http://www.w3.org/2000/svg';
const PTZ_COL = {
  t2: 'rgba(255,255,255,0.65)',
  t3: 'rgba(255,255,255,0.40)',
  bg1: '#0F1730',
  bg2: '#1B2746',
  bg3: '#0a1022',
  bd: 'rgba(255,255,255,0.14)',
  bl: '#60A5FA',
  blt: '#85B7EB',
  gr: '#22C55E',
};
// Legacy WALL_HEIGHT_M — the compass coverage band assumes the camera sits at
// wall height + 0.5 m (v685: matches the real 3D mount height).
const WALL_HEIGHT_M = 2.8;

/** Legacy _bld3dParseRtspUrl — rtsp://[user[:pwd]@]host[:port]/path (edit seeding). */
const RTSP_SEED_RE =
  /^rtsp:\/\/(?:([^:@/]+)(?::([^@/]+))?@)?([^/:]+)(?::(\d+))?(\/.*)?$/;
/** Legacy _bld3dParsePasteRtsp — a hair looser (rtsps, empty pwd, query cut). */
const RTSP_PASTE_RE =
  /^rtsps?:\/\/(?:([^:@/]+)(?::([^@/]*))?@)?([^/:]+)(?::(\d+))?(\/[^?]*)?/i;

type PtzKey = 'tilt' | 'fov' | 'fovV' | 'rotation';

/**
 * The shared 3-step camera drawer (Direction · Setup · AI) — port of the
 * legacy #bld3d-prompt panel in its ROAD styling (fixed, 324 px, z 100000).
 * Parity quirks kept on purpose (D8): Enter in the name field saves from any
 * step, no Escape-close, range is a seeded constant with no control, the AI
 * dict always carries every key (dimming is visual only).
 */
@Component({
  selector: 'lib-acam-camera-drawer',
  standalone: false,
  templateUrl: './camera-drawer.component.html',
  styleUrls: ['./camera-drawer.component.scss'],
  encapsulation: ViewEncapsulation.None,
})
export class CameraDrawerComponent
  implements OnInit, OnChanges, AfterViewInit, OnDestroy
{
  @Input() mode: 'road-new' | 'road-edit' = 'road-new';
  @Input() seed!: DrawerSeed;
  @Output() saved = new EventEmitter<DrawerSaveValues>();
  @Output() cancelled = new EventEmitter<void>();
  @Output() ptzChanged = new EventEmitter<{
    rotation: number;
    fov: number;
    range: number;
  }>();

  @ViewChild('ptzTilt') ptzTiltRef?: ElementRef<SVGSVGElement>;
  @ViewChild('ptzComp') ptzCompRef?: ElementRef<SVGSVGElement>;

  step = 1; // internal 1..3 — displayed as dots 2/3/4 behind the synthetic Location dot

  name = '';
  tilt = 0;
  fov = 90;
  fovV = 60;
  rotation = 0;
  range = 12; // seeded only — no control (D8)

  // ── step 2 (Setup) ──
  paste = '';
  pasteState: '' | 'valid' | 'invalid' = '';
  ip = '';
  port = '';
  path = '';
  user = '';
  pwd = '';
  composed = '';
  codec = '';
  status: 'offline' | 'checking' | 'online' = 'offline';
  testing = false;
  testLabel = '';
  previewKind: '' | 'mjpeg' | 'youtube' | 'error' = '';
  previewUrl = '';
  previewSafeUrl: SafeResourceUrl | null = null;
  previewClock = '--:--:--';

  // ── step 3 (AI) ──
  ai: CameraAi = seedCameraAi(null);
  accPeople = true;
  accVehicles = false;
  accRecording = false;
  readonly vclasses = CAM_AI_VCLASSES;

  saveBusy = false;

  private sliderDefs: Record<string, AiSliderDef> = {};
  private handle: PreviewHandle | null = null;
  private clockTimer: ReturnType<typeof setInterval> | null = null;
  private autoTestTimer: ReturnType<typeof setTimeout> | null = null;
  private destroyed = false;

  constructor(
    private probe: StreamProbeService,
    private sanitizer: DomSanitizer,
    private i18n: TranslateService
  ) {
    for (const d of CAM_AI_SLIDERS) this.sliderDefs[d.key as string] = d;
    this.testLabel = this.i18n.instant('CAMERA_WIZARD.TEST_CONNECTION');
  }

  ngOnInit(): void {
    this.seedFromInput();
  }

  /** A second placement while the drawer is open replaces the `seed` input
      (the *ngIf keeps this instance alive) — re-seed the whole form like the
      legacy _openRoadCamWizard did on every placement. */
  ngOnChanges(changes: SimpleChanges): void {
    const c = changes['seed'];
    if (!c || c.firstChange) return; // first seeding runs in ngOnInit
    if (this.autoTestTimer) {
      clearTimeout(this.autoTestTimer);
      this.autoTestTimer = null;
    }
    this.setStatus('offline'); // retest path: stops + releases any running preview worker
    this.testing = false;
    this.testLabel = this.i18n.instant('CAMERA_WIZARD.TEST_CONNECTION');
    this.step = 1;
    this.seedFromInput();
    // PTZ SVGs still show the previous camera — redraw with the new seed
    setTimeout(() => this.drawPtz(), 30);
  }

  private seedFromInput(): void {
    const s = this.seed;
    this.name = s.name || '';
    this.tilt = s.tilt;
    this.fov = s.fov;
    this.fovV = s.fovV;
    this.rotation = s.rotation;
    this.range = s.range;
    this.ai = seedCameraAi(s.ai);
    this.codec = s.codec || '';
    // connection fields start clean — a stale form must not survive a re-seed
    this.paste = '';
    this.pasteState = '';
    this.ip = '';
    this.port = '';
    this.path = '';
    this.user = '';
    this.pwd = '';
    this.composed = '';
    if (s.rtsp) {
      // legacy _openPromptForExistingCamera: YouTube URL refills the paste
      // field; an RTSP URL decomposes back into the connection fields
      if (this.probe.youtubeId(s.rtsp)) {
        this.paste = s.rtsp;
        this.pasteState = 'valid';
      } else {
        const m = s.rtsp.match(RTSP_SEED_RE);
        if (m) {
          this.user = m[1] || '';
          this.pwd = m[2] || '';
          this.ip = m[3] || '';
          this.port = m[4] || '';
          this.path = m[5] || '';
        }
      }
      this.updateRtspPreview();
    }
  }

  ngAfterViewInit(): void {
    // legacy v755: the panel had no size at first paint — staggered redraws
    for (const ms of [40, 160, 360]) setTimeout(() => this.drawPtz(), ms);
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    if (this.autoTestTimer) clearTimeout(this.autoTestTimer);
    this.stopPreview();
  }

  /* ── stepper ── */

  goStep(n: number): void {
    n = Math.max(1, Math.min(3, n));
    this.step = n;
    // PTZ SVG paths go stale while the panel is hidden — redraw on entry
    if (n === 1) setTimeout(() => this.drawPtz(), 30);
    if (n === 2) this.updateRtspPreview();
  }

  /* ── step 1 — Direction ── */

  onPtz(key: PtzKey, ev: Event): void {
    const v = parseInt((ev.target as HTMLInputElement).value, 10) || 0;
    this[key] = v;
    this.drawPtz();
  }

  get tiltLabel(): string {
    return (this.tilt > 0 ? '+' : '') + this.tilt + '°';
  }
  get rotationLabel(): string {
    return this.rotation + '° ' + this.compassLabel(this.rotation);
  }

  onNameEnter(ev: Event): void {
    ev.preventDefault();
    void this.save(); // D8: Enter in the name field commits from ANY step
  }

  /* ── step 2 — Setup ── */

  onPasteInput(): void {
    const val = (this.paste || '').trim();
    if (!val) {
      this.pasteState = '';
      return;
    }
    if (this.probe.youtubeId(val)) {
      // v810: YouTube URL accepted directly — it IS the stream source
      this.pasteState = 'valid';
      this.composed = val;
      this.scheduleAutoTest();
      return;
    }
    const m = val.match(RTSP_PASTE_RE);
    if (!m) {
      this.pasteState = 'invalid';
      return;
    }
    this.user = m[1] || '';
    this.pwd = m[2] || '';
    this.ip = m[3] || '';
    this.port = m[4] || '';
    this.path = m[5] || '';
    this.pasteState = 'valid';
    this.updateRtspPreview();
    this.scheduleAutoTest();
  }

  updateRtspPreview(): void {
    const pasted = (this.paste || '').trim();
    if (pasted && this.probe.youtubeId(pasted)) {
      this.composed = pasted;
      return;
    }
    if (!this.ip || !this.path) {
      this.composed = '';
      this.setStatus('offline');
      return;
    }
    const auth =
      this.user && this.pwd
        ? this.user + ':' + this.pwd + '@'
        : this.user
        ? this.user + '@'
        : '';
    const portStr = this.port ? ':' + this.port : '';
    const pathStr = this.path.startsWith('/') ? this.path : '/' + this.path;
    this.composed = 'rtsp://' + auth + this.ip + portStr + pathStr;
    // any field change drops back to Offline until the user re-tests
    this.setStatus('offline');
  }

  setCodec(c: string): void {
    this.codec = c; // single-select, no deselect (legacy chip behaviour)
  }

  async testConnection(): Promise<void> {
    if (this.testing) return;
    this.testing = true;
    this.testLabel = this.i18n.instant('CAMERA_WIZARD.TESTING');
    this.setStatus('checking'); // stops + releases any prior preview worker
    const url = this.composed;
    if (!url) {
      this.setStatus('offline');
      this.testing = false;
      this.testLabel = this.i18n.instant('CAMERA_WIZARD.TEST_CONNECTION');
      return;
    }
    const h = await this.probe.startPreview(url);
    if (this.destroyed) {
      // drawer torn down mid-probe — release the fresh worker, never adopt it
      if (h && h.kind === 'mjpeg' && h.wid && !h.reused) this.probe.stop(h.wid);
      return;
    }
    this.testing = false;
    if (!h) {
      this.setStatus('offline');
      this.previewKind = 'error';
      this.testLabel = this.i18n.instant('CAMERA_WIZARD.TEST_CONNECTION');
      return;
    }
    this.handle = h;
    this.status = 'online';
    if (h.kind === 'youtube') {
      this.previewKind = 'youtube';
      this.previewSafeUrl = this.sanitizer.bypassSecurityTrustResourceUrl(
        h.url
      );
      this.testLabel = this.i18n.instant('CAMERA_WIZARD.YOUTUBE_READY');
    } else {
      this.previewKind = 'mjpeg';
      this.previewUrl = h.url;
      this.testLabel = this.i18n.instant('CAMERA_WIZARD.RETEST_CONNECTION');
    }
    this.startClock();
  }

  private scheduleAutoTest(): void {
    // legacy: a successful paste auto-triggers Test after 150 ms
    if (this.autoTestTimer) clearTimeout(this.autoTestTimer);
    this.autoTestTimer = setTimeout(() => {
      void this.testConnection();
    }, 150);
  }

  private setStatus(s: 'offline' | 'checking' | 'online'): void {
    this.status = s;
    if (s !== 'online') this.stopPreview();
  }

  private stopPreview(): void {
    if (this.clockTimer) {
      clearInterval(this.clockTimer);
      this.clockTimer = null;
    }
    // v1046: NEVER stop a reused worker — that kills someone else's stream
    if (
      this.handle &&
      this.handle.kind === 'mjpeg' &&
      this.handle.wid &&
      !this.handle.reused
    ) {
      this.probe.stop(this.handle.wid);
    }
    this.handle = null;
    this.previewKind = '';
    this.previewUrl = '';
    this.previewSafeUrl = null;
  }

  private startClock(): void {
    if (this.destroyed) return; // never arm the 1 s interval after teardown
    const tick = () => {
      const d = new Date();
      const p = (n: number) => String(n).padStart(2, '0');
      this.previewClock =
        p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
    };
    tick();
    if (this.clockTimer) clearInterval(this.clockTimer);
    this.clockTimer = setInterval(tick, 1000);
  }

  /* ── step 3 — AI ── */

  featOn(key: string): boolean {
    return !!(this.ai as unknown as Record<string, boolean>)[key];
  }

  toggleFeat(key: string): void {
    const a = this.ai as unknown as Record<string, boolean>;
    a[key] = !a[key];
  }

  aiNum(key: string): number {
    return (this.ai as unknown as Record<string, number>)[key];
  }

  fmtAi(key: string): string {
    const d = this.sliderDefs[key];
    const v = this.aiNum(key);
    return d ? d.fmt(v) : String(v);
  }

  onAiSlider(key: string, ev: Event): void {
    const v = parseFloat((ev.target as HTMLInputElement).value);
    if (!isNaN(v)) (this.ai as unknown as Record<string, number>)[key] = v;
  }

  vcOn(c: string): boolean {
    return this.ai.vehicle_classes.includes(c);
  }

  toggleVc(c: string): void {
    const i = this.ai.vehicle_classes.indexOf(c);
    if (i >= 0) this.ai.vehicle_classes.splice(i, 1);
    else this.ai.vehicle_classes.push(c);
  }

  /* ── save / cancel ── */

  async save(): Promise<void> {
    if (this.saveBusy) return; // legacy _camGateBusy double-submit latch
    const rtsp = this.composed;
    let pass = true;
    // save gate (v1012): probe only a composed non-YouTube URL
    if (rtsp && !this.probe.youtubeId(rtsp)) {
      this.saveBusy = true;
      let verdict: ProbeVerdict = 'skip';
      try {
        verdict = await this.probe.probe(rtsp, 6500);
      } finally {
        this.saveBusy = false;
      }
      if (this.destroyed) return; // torn down mid-probe — no confirm, no save
      if (verdict === 'fail') {
        pass = confirm(
          "Could not connect to this camera's stream.\n\n" +
            'Check the RTSP URL and the camera network, or press OK to save it anyway.'
        );
      } else if (verdict === 'ok') {
        this.toast('✓ Camera stream connected', true);
      }
    }
    if (!pass) return;
    this.saved.emit(this.collect());
  }

  cancel(): void {
    this.stopPreview();
    this.cancelled.emit();
  }

  private collect(): DrawerSaveValues {
    return {
      name: this.name.trim() || 'Road camera',
      rotation: this.rotation,
      fov: this.fov,
      fovV: this.fovV,
      range: this.seed.range,
      tilt: this.tilt,
      // legacy edit only overwrote `if (rtsp)` / `if (codec)` — an empty
      // composer / no chip must not wipe the stored values on edit
      rtsp: this.composed || this.seed.rtsp || '',
      codec: this.codec || this.seed.codec || '',
      ai: {
        ...this.ai,
        vehicle_classes: this.ai.vehicle_classes.length
          ? this.ai.vehicle_classes.slice()
          : CAM_AI_VCLASSES.slice(),
      },
    };
  }

  /** Legacy _camToast — layered ABOVE the drawer (D9: z 100001 > z 100000). */
  private toast(msg: string, ok: boolean): void {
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

  /* ── PTZ illustrations — verbatim port of _bld3dDrawPtz + helpers ── */

  private drawPtz(): void {
    this.drawTilt(this.tilt, this.fovV);
    this.drawCompass(this.rotation, this.fov, this.tilt, this.fovV, this.range);
    // legacy mirrored every redraw onto the live map cone (_roadConeLiveUpdate)
    this.ptzChanged.emit({
      rotation: this.rotation,
      fov: this.fov,
      range: this.range,
    });
  }

  private svgEl(
    tag: string,
    attrs: Record<string, string | number>,
    parent: Element
  ): Element {
    const e = document.createElementNS(PTZ_NS, tag);
    for (const k of Object.keys(attrs)) e.setAttribute(k, String(attrs[k]));
    parent.appendChild(e);
    return e;
  }

  private svgTxt(
    attrs: Record<string, string | number>,
    parent: Element,
    text: string
  ): Element {
    const e = document.createElementNS(PTZ_NS, 'text');
    for (const k of Object.keys(attrs)) e.setAttribute(k, String(attrs[k]));
    e.textContent = text;
    parent.appendChild(e);
    return e;
  }

  private compassLabel(d: number): string {
    if (d <= 22 || d > 337) return 'N';
    if (d <= 67) return 'NE';
    if (d <= 112) return 'E';
    if (d <= 157) return 'SE';
    if (d <= 202) return 'S';
    if (d <= 247) return 'SW';
    if (d <= 292) return 'W';
    return 'NW';
  }

  private drawTilt(tilt: number, fovV: number): void {
    const svg = this.ptzTiltRef ? this.ptzTiltRef.nativeElement : null;
    if (!svg) return;
    svg.innerHTML = '';
    const C = PTZ_COL;
    const W = 252,
      H = 188,
      px = 42,
      py = 94,
      arm = 58,
      ray = 122;
    const tR = (-tilt * Math.PI) / 180;
    const ax = px + arm * Math.cos(tR),
      ay = py + arm * Math.sin(tR);
    // side view — the angular spread here is the VERTICAL FOV (v625)
    const hc = ((fovV / 2) * Math.PI) / 180;
    const r1x = ax + ray * Math.cos(tR - hc),
      r1y = ay + ray * Math.sin(tR - hc);
    const r2x = ax + ray * Math.cos(tR + hc),
      r2y = ay + ray * Math.sin(tR + hc);
    const f = (n: number) => n.toFixed(2);
    this.svgEl(
      'line',
      {
        x1: px,
        y1: py,
        x2: W,
        y2: py,
        stroke: 'rgba(255,255,255,0.10)',
        'stroke-width': '1',
        'stroke-dasharray': '4 3',
      },
      svg
    );
    this.svgTxt(
      {
        x: W - 3,
        y: py - 4,
        'text-anchor': 'end',
        'font-size': '9',
        fill: C.t3,
        'font-family': 'system-ui',
      },
      svg,
      '0°'
    );
    if (tilt !== 0) {
      const aR = 28,
        aex = f(px + aR * Math.cos(tR)),
        aey = f(py + aR * Math.sin(tR)),
        sw = tilt < 0 ? 1 : 0;
      this.svgEl(
        'path',
        {
          d: `M ${px + aR} ${py} A ${aR} ${aR} 0 0 ${sw} ${aex} ${aey}`,
          fill: `${C.gr}30`,
          stroke: C.gr,
          'stroke-width': '1',
          opacity: '0.85',
        },
        svg
      );
      this.svgTxt(
        {
          x: f(px + aR * Math.cos(tR / 2) + 8),
          y: f(py + aR * Math.sin(tR / 2) + 1),
          'text-anchor': 'start',
          'font-size': '9',
          fill: C.gr,
          'font-family': 'system-ui',
        },
        svg,
        `${tilt > 0 ? '+' : ''}${tilt}°`
      );
    }
    this.svgEl(
      'polygon',
      {
        points: `${f(ax)},${f(ay)} ${f(r1x)},${f(r1y)} ${f(r2x)},${f(r2y)}`,
        fill: `${C.bl}18`,
      },
      svg
    );
    this.svgEl(
      'line',
      {
        x1: f(ax),
        y1: f(ay),
        x2: f(r1x),
        y2: f(r1y),
        stroke: C.bl,
        'stroke-width': '1',
        opacity: '0.5',
        'stroke-dasharray': '5 4',
      },
      svg
    );
    this.svgEl(
      'line',
      {
        x1: f(ax),
        y1: f(ay),
        x2: f(r2x),
        y2: f(r2y),
        stroke: C.bl,
        'stroke-width': '1',
        opacity: '0.5',
        'stroke-dasharray': '5 4',
      },
      svg
    );
    this.svgEl(
      'rect',
      {
        x: px - 7,
        y: py - 22,
        width: 14,
        height: 44,
        rx: '3',
        fill: C.bg2,
        stroke: C.bd,
        'stroke-width': '0.5',
      },
      svg
    );
    this.svgEl(
      'line',
      {
        x1: px,
        y1: py,
        x2: f(ax),
        y2: f(ay),
        stroke: C.t3,
        'stroke-width': '2',
        'stroke-linecap': 'round',
      },
      svg
    );
    const g = this.svgEl(
      'g',
      { transform: `translate(${f(ax)},${f(ay)}) rotate(${-tilt})` },
      svg
    );
    this.svgEl(
      'rect',
      {
        x: '0',
        y: '-7.5',
        width: '26',
        height: '15',
        rx: '3',
        fill: C.bg2,
        stroke: C.blt,
        'stroke-width': '1.5',
      },
      g
    );
    this.svgEl(
      'circle',
      {
        cx: '28',
        cy: '0',
        r: '5',
        fill: C.bg3,
        stroke: C.bl,
        'stroke-width': '1.5',
      },
      g
    );
    this.svgEl('circle', { cx: '28', cy: '0', r: '2', fill: C.bl }, g);
    this.svgEl(
      'circle',
      {
        cx: px,
        cy: py,
        r: '5',
        fill: C.bg1,
        stroke: C.t3,
        'stroke-width': '1.5',
      },
      svg
    );
    this.svgEl('circle', { cx: px, cy: py, r: '2', fill: C.t3 }, svg);
    const arr = tilt > 0 ? '↑' : tilt < 0 ? '↓' : '→';
    this.svgTxt(
      {
        x: W - 4,
        y: H - 5,
        'text-anchor': 'end',
        'font-size': '11',
        fill: C.t2,
        'font-family': 'system-ui',
      },
      svg,
      `${arr} ${tilt > 0 ? '+' : ''}${tilt}°`
    );
  }

  private drawCompass(
    comp: number,
    cov: number,
    tilt: number,
    fovV: number,
    range: number
  ): void {
    const svg = this.ptzCompRef ? this.ptzCompRef.nativeElement : null;
    if (!svg) return;
    svg.innerHTML = '';
    const C = PTZ_COL;
    const cx = 109,
      cy = 106,
      r = 82;
    const cRad = ((comp - 90) * Math.PI) / 180;
    const hc = ((cov / 2) * Math.PI) / 180;
    const l1r = cRad - hc,
      l2r = cRad + hc;
    const la = cov > 180 ? 1 : 0;
    const f = (n: number) => n.toFixed(2);
    // visible-on-the-floor band [d_close, d_far] from vertical FOV + tilt +
    // mount height, mapped so 5 m = full compass radius (v625/v685 math)
    const apexY = WALL_HEIGHT_M + 0.5;
    const halfV = (fovV * Math.PI) / 180 / 2;
    const tiltRad = (tilt * Math.PI) / 180;
    const upperV = tiltRad + halfV;
    const lowerV = tiltRad - halfV;
    let dClose = 0;
    let dFar = range;
    if (lowerV < 0) dClose = apexY / Math.tan(-lowerV);
    if (upperV < 0) dFar = Math.min(range, apexY / Math.tan(-upperV));
    if (lowerV >= 0) {
      dClose = range;
      dFar = range;
    } // looking entirely up
    const pxPerM = r / 5;
    const rIn = Math.max(0, Math.min(r, dClose * pxPerM));
    const rOut = Math.max(0, Math.min(r, dFar * pxPerM));
    this.svgEl(
      'circle',
      { cx, cy, r, fill: C.bg3, stroke: C.bd, 'stroke-width': '0.5' },
      svg
    );
    this.svgEl(
      'line',
      {
        x1: cx,
        y1: cy - r,
        x2: cx,
        y2: cy + r,
        stroke: 'rgba(255,255,255,0.05)',
        'stroke-width': '0.5',
      },
      svg
    );
    this.svgEl(
      'line',
      {
        x1: cx - r,
        y1: cy,
        x2: cx + r,
        y2: cy,
        stroke: 'rgba(255,255,255,0.05)',
        'stroke-width': '0.5',
      },
      svg
    );
    if (rOut > rIn + 0.5) {
      const l1xOut = cx + rOut * Math.cos(l1r),
        l1yOut = cy + rOut * Math.sin(l1r);
      const l2xOut = cx + rOut * Math.cos(l2r),
        l2yOut = cy + rOut * Math.sin(l2r);
      let path: string;
      if (rIn < 0.5) {
        path = `M ${cx} ${cy} L ${f(l1xOut)} ${f(
          l1yOut
        )} A ${rOut} ${rOut} 0 ${la} 1 ${f(l2xOut)} ${f(l2yOut)} Z`;
      } else {
        const l1xIn = cx + rIn * Math.cos(l1r),
          l1yIn = cy + rIn * Math.sin(l1r);
        const l2xIn = cx + rIn * Math.cos(l2r),
          l2yIn = cy + rIn * Math.sin(l2r);
        path =
          `M ${f(l1xIn)} ${f(l1yIn)} L ${f(l1xOut)} ${f(l1yOut)} ` +
          `A ${rOut} ${rOut} 0 ${la} 1 ${f(l2xOut)} ${f(l2yOut)} ` +
          `L ${f(l2xIn)} ${f(l2yIn)} ` +
          `A ${rIn} ${rIn} 0 ${la} 0 ${f(l1xIn)} ${f(l1yIn)} Z`;
      }
      this.svgEl('path', { d: path, fill: `${C.bl}20` }, svg);
      this.svgEl(
        'path',
        {
          d: `M ${f(l1xOut)} ${f(l1yOut)} A ${rOut} ${rOut} 0 ${la} 1 ${f(
            l2xOut
          )} ${f(l2yOut)}`,
          fill: 'none',
          stroke: C.bl,
          'stroke-width': '1.5',
        },
        svg
      );
      if (rIn >= 0.5) {
        const l1xIn = cx + rIn * Math.cos(l1r),
          l1yIn = cy + rIn * Math.sin(l1r);
        const l2xIn = cx + rIn * Math.cos(l2r),
          l2yIn = cy + rIn * Math.sin(l2r);
        this.svgEl(
          'path',
          {
            d: `M ${f(l1xIn)} ${f(l1yIn)} A ${rIn} ${rIn} 0 ${la} 1 ${f(
              l2xIn
            )} ${f(l2yIn)}`,
            fill: 'none',
            stroke: C.bl,
            'stroke-width': '1',
            opacity: '0.55',
          },
          svg
        );
      }
      const r1Start = Math.max(rIn, 0);
      this.svgEl(
        'line',
        {
          x1: f(cx + r1Start * Math.cos(l1r)),
          y1: f(cy + r1Start * Math.sin(l1r)),
          x2: f(l1xOut),
          y2: f(l1yOut),
          stroke: C.bl,
          'stroke-width': '1',
          opacity: '0.6',
          'stroke-dasharray': '4 3',
        },
        svg
      );
      this.svgEl(
        'line',
        {
          x1: f(cx + r1Start * Math.cos(l2r)),
          y1: f(cy + r1Start * Math.sin(l2r)),
          x2: f(l2xOut),
          y2: f(l2yOut),
          stroke: C.bl,
          'stroke-width': '1',
          opacity: '0.6',
          'stroke-dasharray': '4 3',
        },
        svg
      );
    }
    this.svgEl(
      'line',
      {
        x1: cx,
        y1: cy,
        x2: f(cx + r * 0.62 * Math.cos(cRad)),
        y2: f(cy + r * 0.62 * Math.sin(cRad)),
        stroke: C.blt,
        'stroke-width': '2',
        'stroke-linecap': 'round',
      },
      svg
    );
    for (const [lbl, deg] of [
      ['N', 0],
      ['E', 90],
      ['S', 180],
      ['W', 270],
    ] as [string, number][]) {
      const rad = ((deg - 90) * Math.PI) / 180;
      this.svgTxt(
        {
          x: f(cx + (r + 14) * Math.cos(rad)),
          y: f(cy + (r + 14) * Math.sin(rad)),
          'text-anchor': 'middle',
          'dominant-baseline': 'central',
          'font-size': '9',
          'font-weight': '600',
          'font-family': 'system-ui',
          fill: lbl === 'N' ? C.blt : C.t3,
        },
        svg,
        lbl
      );
    }
    this.svgEl(
      'circle',
      { cx, cy, r: '8', fill: C.bg2, stroke: C.blt, 'stroke-width': '1.5' },
      svg
    );
    this.svgEl('circle', { cx, cy, r: '3', fill: C.blt }, svg);
    this.svgTxt(
      {
        x: cx,
        y: cy + r + 17,
        'text-anchor': 'middle',
        'font-size': '11',
        'font-family': 'system-ui',
        fill: C.t2,
      },
      svg,
      `${comp}° ${this.compassLabel(comp)}`
    );
  }
}
