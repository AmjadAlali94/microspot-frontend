import { Injectable, Injector } from '@angular/core';
import { EngineDiscoveryService } from './engine-discovery.service';

export type ProbeVerdict = 'ok' | 'fail' | 'skip';

export interface PreviewHandle {
  kind: 'mjpeg' | 'youtube';
  wid?: string; // engine worker id (mjpeg)
  reused?: boolean;
  url: string; // feed URL or the YouTube embed URL
}

/**
 * One stream-probe engine for the wizard's "Test connection" AND the save
 * gate — folds the two legacy copies (_camProbeStream + _bld3dTestConnection).
 * Rules kept verbatim (v1012/v1046): POST /start → poll /status every 700 ms
 * within the budget; success = status live|connected or fps>0; the probe
 * worker is released ONLY when the engine did NOT reuse an existing one —
 * stopping a reused worker knocks out someone else's live stream for 60 s.
 */
@Injectable({ providedIn: 'root' })
export class StreamProbeService {
  private discovery: EngineDiscoveryService;

  constructor(injector: Injector) {
    this.discovery = injector.get(EngineDiscoveryService);
  }

  /** Legacy _extractYouTubeId — any common URL shape, '' when not YouTube. */
  youtubeId(url: string | null | undefined): string {
    if (!url) return '';
    const s = String(url).trim();
    if (!/youtu\.?be/i.test(s)) return '';
    let m = s.match(/youtu\.be\/([A-Za-z0-9_-]{6,})/i);
    if (m && m[1]) return m[1].split(/[?&#]/)[0];
    m = s.match(/[?&]v=([A-Za-z0-9_-]{6,})/i);
    if (m && m[1]) return m[1];
    m = s.match(/youtube\.com\/(?:live|embed|shorts|v)\/([A-Za-z0-9_-]{6,})/i);
    if (m && m[1]) return m[1].split(/[?&#]/)[0];
    return '';
  }

  /** Save-gate probe. Empty URL / YouTube are unprobeable → caller saves as-is. */
  async probe(url: string, budgetMs = 6500): Promise<ProbeVerdict> {
    let wid: string | null = null;
    let reused = false;
    try {
      const r = await fetch(this.discovery.url('/start'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });
      const j = await r.json();
      if (!j || !j.id) return 'fail';
      wid = j.id;
      reused = !!j.reused;
    } catch {
      return 'skip'; // proxy unreachable → save proceeds unchecked (legacy)
    }
    const t0 = Date.now();
    let verdict: ProbeVerdict = 'fail';
    while (Date.now() - t0 < budgetMs) {
      await new Promise((res) => setTimeout(res, 700));
      try {
        const s = await (await fetch(this.discovery.url('/status'))).json();
        const w = (s.workers || []).find((x: { id: string }) => x.id === wid);
        if (!w) break; // worker gone → fail
        if (
          w.status === 'live' ||
          w.status === 'connected' ||
          (w.fps || 0) > 0
        ) {
          verdict = 'ok';
          break;
        }
        if (w.status === 'error') break;
      } catch {
        /* poll hiccup — keep trying within budget */
      }
    }
    if (wid && !reused) this.stop(wid);
    return verdict;
  }

  /** Step-2 live preview: YouTube → iframe embed; else engine MJPEG worker. */
  async startPreview(url: string): Promise<PreviewHandle | null> {
    const yt = this.youtubeId(url);
    if (yt) {
      return {
        kind: 'youtube',
        url: `https://www.youtube.com/embed/${yt}?autoplay=1&mute=1`,
      };
    }
    try {
      const r = await fetch(this.discovery.url('/start'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });
      const j = await r.json();
      if (!j || !j.id) return null;
      return {
        kind: 'mjpeg',
        wid: j.id,
        reused: !!j.reused,
        url: this.discovery.url('/feed/' + j.id) + '?t=' + Date.now(),
      };
    } catch {
      return null;
    }
  }

  /** Release a preview/probe worker (never called for reused workers). */
  stop(wid: string): void {
    try {
      void fetch(this.discovery.url('/stop/' + wid), { method: 'POST' });
    } catch {
      /* engine gone — nothing to release */
    }
  }
}
