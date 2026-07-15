import {
  Component,
  EventEmitter,
  HostListener,
  Injector,
  Input,
  OnDestroy,
  OnInit,
  Output,
  ViewEncapsulation,
} from '@angular/core';
import {
  SafeHtml,
  SafeResourceUrl,
  DomSanitizer,
} from '@angular/platform-browser';
import { BaseMapComponent } from '../../core/base/base-map.component';
import { PlanElement } from '../../../camera-wizard/core/models/camera.model';
import { StreamProbeService } from '../../../shared-module/services/stream-probe.service';

const PROXY_KEY = 'microspot_rtsp_proxy_url'; // VERBATIM legacy key (v677)

// RTSP stream TEST modal of the plan-editor viewer (legacy `rtsp-modal`,
// dash-building3d.js 1999–2075 + 2586–2795 + map.html 1570):
//   1. POST the camera's RTSP URL to <proxy>/start
//   2. point an <img> at <proxy>/feed/<id> (browsers render MJPEG in <img>)
//   3. YouTube URLs short-circuit to an iframe embed (v810)
//   4. the URL is SAVED onto the camera's plan element (v678 — it travels
//      in the plans doc, on Play and on blur)
// v1046 deviation-for-safety (matches the ported wizard): a REUSED engine
// worker is never /stop-ped — killing it knocks out its other consumer for
// 60 s; only workers this modal created get released.
@Component({
  selector: 'app-stream-test-modal',
  templateUrl: './stream-test-modal.component.html',
  styleUrls: ['./stream-test-modal.component.scss'],
  standalone: false,
  encapsulation: ViewEncapsulation.None,
})
export class StreamTestModalComponent
  extends BaseMapComponent
  implements OnInit, OnDestroy
{
  @Input() cam: PlanElement | null = null;
  @Input() gId = '';
  @Input() floor = 1;
  @Input() elIdx = -1;
  @Output() closed = new EventEmitter<void>();

  title = 'Test stream';
  url = '';
  proxy = 'http://127.0.0.1:8766';
  // stream area state machine: empty | connecting | mjpeg | youtube | stopped | failed
  streamState:
    | 'empty'
    | 'connecting'
    | 'mjpeg'
    | 'youtube'
    | 'stopped'
    | 'failed' = 'empty';
  feedUrl = '';
  ytUrl: SafeResourceUrl | null = null;
  statusHtml: SafeHtml = ''; // set via setStatus (Angular strips style attrs otherwise)
  stopDisabled = true;

  private wid: string | null = null;
  private widReused = false;
  private probeSvc: StreamProbeService;
  private sanitizer: DomSanitizer;

  constructor(injector: Injector) {
    super(injector);
    this.probeSvc = injector.get(StreamProbeService);
    this.sanitizer = injector.get(DomSanitizer);
  }

  ngOnInit(): void {
    this.title = 'Test stream — ' + ((this.cam && this.cam.name) || 'Camera');
    this.url = (this.cam && this.cam.rtsp ? String(this.cam.rtsp) : '').trim();
    try {
      this.proxy = localStorage.getItem(PROXY_KEY) || this.proxy;
    } catch {
      /* private mode */
    }
  }

  /** legacy _bldiSaveRtspToCamera — write the URL INTO the plan element
   *  (skip when unchanged to avoid rebuild loops from just opening). */
  private saveToCamera(url: string): void {
    const plans = this.cameraStore.getPlans();
    const arr = (plans[String(this.gId)] || {})[String(this.floor)] || [];
    const el = arr[this.elIdx];
    if (!el || el.type !== 'camera') return;
    if ((el.rtsp || '') === url) return;
    el.rtsp = url || '';
    this.cameraStore.rebuildFromPlans(); // commit → mirror + server push
    if (this.cam) this.cam.rtsp = el.rtsp;
  }

  onUrlBlur(): void {
    const v = (this.url || '').trim();
    if (v && this.cam) this.saveToCamera(v); // v678: persist even without Play
  }

  async play(): Promise<void> {
    const url = (this.url || '').trim();
    let proxy = (this.proxy || '').trim().replace(/\/+$/, '');
    if (!url) {
      this.setStatus(
        '<i class="ti ti-alert-triangle" style="color:#F59E0B"></i> Enter an RTSP URL first.'
      );
      return;
    }
    // v810: YouTube fallback — iframe embed, no proxy needed
    const ytId = this.probeSvc.youtubeId(url);
    if (ytId) {
      this.saveToCamera(url);
      this.ytUrl = this.sanitizer.bypassSecurityTrustResourceUrl(
        'https://www.youtube.com/embed/' +
          ytId +
          '?autoplay=1&mute=1&playsinline=1&modestbranding=1&rel=0'
      );
      this.streamState = 'youtube';
      this.setStatus(
        '<i class="ti ti-brand-youtube" style="color:#FF0033"></i> YouTube stream — playing live.'
      );
      this.stopDisabled = false;
      return;
    }
    if (!proxy) {
      this.setStatus(
        '<i class="ti ti-alert-triangle" style="color:#F59E0B"></i> Enter the proxy server URL.'
      );
      return;
    }
    this.saveToCamera(url);
    this.streamState = 'connecting';
    this.setStatus(
      '<i class="ti ti-loader-2 rtsp-spin"></i> Looking for the proxy…'
    );
    this.cdRef.detectChanges();

    // v680: ping the typed proxy; fall back to the discovery scan
    if (!(await this.ping(proxy, 700))) {
      const found = await this.discoverProxy();
      if (found) proxy = found;
    }
    this.proxy = proxy;
    try {
      localStorage.setItem(PROXY_KEY, proxy);
    } catch {
      /* private mode */
    }

    // release a prior worker from THIS modal session (never a reused one)
    this.releaseWorker();

    this.setStatus(
      '<i class="ti ti-loader-2 rtsp-spin"></i> Contacting proxy at <code>' +
        this.esc(proxy) +
        '</code>…'
    );
    this.cdRef.detectChanges();
    try {
      const r = await fetch(proxy + '/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });
      if (!r.ok) throw new Error('proxy returned HTTP ' + r.status);
      const data = await r.json();
      if (!data || !data.id)
        throw new Error((data && data.error) || 'no worker id returned');
      this.wid = data.id;
      this.widReused = !!data.reused;
      this.feedUrl = proxy + '/feed/' + data.id + '?t=' + Date.now();
      this.streamState = 'mjpeg';
      this.setStatus(
        '<div><i class="ti ti-circle-check" style="color:#5EE3A5"></i> Worker <code>' +
          this.esc(data.id) +
          '</code>' +
          (data.reused ? ' (reused existing)' : ' (new)') +
          ' · proxy: <code>' +
          this.esc(proxy) +
          '</code></div>' +
          '<div style="opacity:0.55; font-size:11px">URL saved to this camera — will be in the next data export.</div>'
      );
      this.stopDisabled = false;
    } catch (e) {
      this.streamState = 'failed';
      this.setStatus(
        '<div><i class="ti ti-alert-triangle" style="color:#F20F66"></i> Could not reach proxy at <code>' +
          this.esc(proxy) +
          '</code> or anywhere on 8765–8785</div>' +
          '<div style="opacity:0.55; margin-top:4px; font-size:11px">Is the engine running?<br>' +
          '<span style="color:#F20F66">' +
          this.esc((e as Error).message || String(e)) +
          '</span></div>'
      );
      this.stopDisabled = true;
    }
    this.cdRef.detectChanges();
  }

  onFeedError(ev: Event): void {
    const img = ev.target as HTMLImageElement | null;
    if (img) img.style.display = 'none';
  }

  stop(): void {
    this.releaseWorker();
    this.feedUrl = ''; // drop the <img> src → closes the MJPEG socket
    this.ytUrl = null;
    this.streamState = 'stopped';
    this.statusHtml = '';
    this.stopDisabled = true;
  }

  close(): void {
    this.stop(); // best-effort release (legacy close calls stop)
    this.closed.emit();
  }

  @HostListener('document:keydown.escape')
  onEsc(): void {
    this.close();
  }

  /** v1046: only workers this modal CREATED are released. */
  private releaseWorker(): void {
    if (this.wid && !this.widReused) {
      const p = (this.proxy || '').replace(/\/+$/, '');
      try {
        void fetch(p + '/stop/' + this.wid, { method: 'POST' });
      } catch {
        /* engine gone */
      }
    }
    this.wid = null;
    this.widReused = false;
  }

  private async ping(base: string, ms: number): Promise<boolean> {
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), ms);
      const r = await fetch(base + '/config', { signal: ctl.signal });
      clearTimeout(t);
      return r.ok;
    } catch {
      return false;
    }
  }

  /** legacy _bld3dDiscoverProxy: scan 8765..8785 (first hit wins). */
  private async discoverProxy(): Promise<string> {
    for (let port = 8765; port <= 8785; port++) {
      const base = 'http://127.0.0.1:' + port;
      if (await this.ping(base, 350)) return base;
    }
    return '';
  }

  private setStatus(html: string): void {
    this.statusHtml = this.sanitizer.bypassSecurityTrustHtml(html);
  }

  private esc(s: string): string {
    return String(s).replace(/[&<>"]/g, (c) =>
      c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&quot;'
    );
  }

  override ngOnDestroy(): void {
    this.releaseWorker();
    super.ngOnDestroy();
  }
}
