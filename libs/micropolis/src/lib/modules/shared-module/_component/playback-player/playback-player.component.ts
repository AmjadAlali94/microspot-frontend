// Shared playback player — live MJPEG or the recorded clip at an exact second,
// with the v1111 person-isolation curtain (50% veil + gold cut-out).
// Used by: detection-log (now), recordings + people (when they migrate).
import {
  Component, ElementRef, EventEmitter, Injector, Input, OnChanges, OnDestroy,
  Output, SimpleChanges, ViewChild, ViewEncapsulation,
} from '@angular/core';
import { BaseComponent } from '../../../../base/base.component';
import { PlaybackHttpService } from '../../services/http-services/playback-http.service';
import { SpotlightBox } from '../../models/spotlight-track.model';

export interface PlaybackSpec {
  title: string;
  sub: string;
  /** live branch: MJPEG worker id */
  live?: { wid: string } | null;
  /** recording branch: look up the clip covering this second */
  lookup?: { cameraId: string; epoch: number; gid?: string | null } | null;
  /** recording branch with a KNOWN clip id — skips /recordings/at (recordings screen) */
  direct?: { recId: number; offset?: number; gid?: string | null } | null;
}

type PlayerState = 'live' | 'looking' | 'video' | 'norec' | 'unreachable';

@Component({
  selector: 'lib-playback-player',
  standalone: false,
  templateUrl: './playback-player.component.html',
  styleUrls: ['./playback-player.component.scss'],
  encapsulation: ViewEncapsulation.None,
})
export class PlaybackPlayerComponent extends BaseComponent implements OnChanges, OnDestroy {
  @Input() spec: PlaybackSpec | null = null;
  @Output() closed = new EventEmitter<void>();

  @ViewChild('vid') vidRef?: ElementRef<HTMLVideoElement>;
  @ViewChild('spotCanvas') canvasRef?: ElementRef<HTMLCanvasElement>;

  playback: PlaybackHttpService;
  mode: PlayerState = 'looking';
  feedSrc = '';
  videoSrc = '';
  private seekOffset = 0;

  // ── spotlight curtain state (verbatim port of _dlSpot) ──
  spotOn = true;
  spotAvailable = false;
  private tracks: SpotlightBox[][] | null = null;
  private trackW = 0;
  private trackH = 0;
  private raf = 0;
  private destroyed = false;

  constructor(injector: Injector) {
    super(injector);
    this.playback = injector.get(PlaybackHttpService);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['spec']) this.openSpec();
  }

  private openSpec() {
    this.teardown();
    const s = this.spec;
    if (!s) return;
    if (s.live && s.live.wid) {
      this.mode = 'live';
      this.feedSrc = this.playback.feedUrl(s.live.wid);
      return;
    }
    if (s.direct) {
      this.videoSrc = this.playback.fileUrl(s.direct.recId);
      this.seekOffset = Math.max(0, Number(s.direct.offset) || 0);
      this.mode = 'video';
      this.loadSpot(s.direct.recId, s.direct.gid || undefined);
      return;
    }
    if (s.lookup) {
      this.mode = 'looking';
      const { cameraId, epoch, gid } = s.lookup;
      this.playback.recordingAt(cameraId, epoch).subscribe((j) => {
        if (this.spec !== s) return;               // superseded
        if (!j) { this.mode = 'unreachable'; return; }
        if (!j.ok || j.rec_id == null) { this.mode = 'norec'; return; }
        this.videoSrc = this.playback.fileUrl(j.rec_id);
        this.seekOffset = Math.max(0, Number(j.offset) || 0);
        this.mode = 'video';
        this.loadSpot(j.rec_id, gid || undefined);
      });
    }
  }

  onMeta() {
    const v = this.vidRef?.nativeElement;
    if (v) { try { v.currentTime = this.seekOffset; } catch { /* not seekable yet */ } }
  }

  onBackdrop(ev: MouseEvent) {
    if (ev.target === ev.currentTarget) this.close();
  }

  close() {
    this.teardown();
    this.closed.emit();
  }

  toggleSpot() { this.spotOn = !this.spotOn; }

  private teardown() {
    if (this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; }
    this.tracks = null;
    this.spotAvailable = false;
    this.spotOn = true;
    this.feedSrc = '';                 // clearing <img> src stops the MJPEG download
    this.videoSrc = '';
    this.mode = 'looking';
  }

  override ngOnDestroy(): void {
    this.destroyed = true;
    this.teardown();
    super.ngOnDestroy();
  }

  private loadSpot(recId: number, gid?: string) {
    const specAtCall = this.spec;
    this.playback.trackFor(recId, gid).subscribe((j) => {
      // a late response must not resurrect the loop after close/destroy/supersede
      if (this.destroyed || this.spec !== specAtCall || this.mode !== 'video') return;
      if (!j || !j.ok || !j.w || !j.h) return;
      const tracks = j.tracks || (j.track ? [j.track] : null);
      if (!tracks || !tracks.length) return;
      this.tracks = tracks;
      this.trackW = j.w;
      this.trackH = j.h;
      this.spotOn = true;
      this.spotAvailable = true;
      // rAF loop OUTSIDE the Angular zone — otherwise every frame triggers
      // app-wide change detection for the whole clip duration
      if (!this.raf) this.ngZone.runOutsideAngular(() => this.drawLoop());
    });
  }

  // binary search + interpolation — verbatim _dlSpotFind
  private spotFind(tr: SpotlightBox[], t: number): number[] | null {
    if (!tr || !tr.length) return null;
    let lo = 0, hi = tr.length - 1, k = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (tr[mid][0] <= t) { k = mid; lo = mid + 1; } else hi = mid - 1;
    }
    const a = (k >= 0) ? tr[k] : null, b = (k + 1 < tr.length) ? tr[k + 1] : null;
    if (a && b && (b[0] - a[0]) <= 1.0 && t <= b[0]) {
      const f = (t - a[0]) / Math.max(b[0] - a[0], 1e-6);
      return [a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f, a[4] + (b[4] - a[4]) * f];
    }
    if (a && (t - a[0]) <= 0.4) return [a[1], a[2], a[3], a[4]];
    if (b && (b[0] - t) <= 0.4) return [b[1], b[2], b[3], b[4]];
    return null;
  }

  // 50% veil + bright cut-outs, letterbox-aware — verbatim _dlSpotDraw
  private drawLoop = () => {
    // self-stop when the curtain has nothing to draw — teardown() nulls tracks,
    // so the loop can never outlive the player (adversarial-review fix)
    if (this.destroyed || !this.tracks) { this.raf = 0; return; }
    const vid = this.vidRef?.nativeElement;
    const cv = this.canvasRef?.nativeElement;
    this.raf = requestAnimationFrame(this.drawLoop);
    if (!vid || !cv) return;
    const vw = vid.clientWidth, vh = vid.clientHeight;
    if (!vw || !vh) return;
    if (cv.width !== vw || cv.height !== vh) { cv.width = vw; cv.height = vh; }
    const g = cv.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, vw, vh);
    if (!this.spotOn || !this.tracks || !this.trackW || !this.trackH) return;
    const ar = this.trackW / this.trackH;
    let dw = vw, dh = vw / ar;
    if (dh > vh) { dh = vh; dw = vh * ar; }
    const dx = (vw - dw) / 2, dy = (vh - dh) / 2;
    g.fillStyle = 'rgba(0,0,0,0.5)';
    g.fillRect(0, 0, vw, vh);
    const sx = dw / this.trackW, sy = dh / this.trackH, pad = 8, t = vid.currentTime;
    for (const tr of this.tracks) {
      const box = this.spotFind(tr, t);
      if (!box) continue;
      const x1 = Math.max(dx, dx + box[0] * sx - pad), y1 = Math.max(dy, dy + box[1] * sy - pad);
      const x2 = Math.min(dx + dw, dx + box[2] * sx + pad), y2 = Math.min(dy + dh, dy + box[3] * sy + pad);
      if (x2 <= x1 || y2 <= y1) continue;
      g.clearRect(x1, y1, x2 - x1, y2 - y1);
      g.strokeStyle = 'rgba(255,214,10,0.9)';
      g.lineWidth = 2;
      g.strokeRect(x1, y1, x2 - x1, y2 - y1);
    }
  };
}
