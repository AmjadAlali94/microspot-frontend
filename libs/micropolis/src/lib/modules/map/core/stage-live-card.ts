// libs/micropolis/src/lib/modules/map/core/stage-live-card.ts
// Framework-free INLINE LIVE CARD above a stage camera dot — parity port of
// legacy map-main.js `_bldStagePlay`/`_bldStagePlayStop` (2673-2799, v1092):
// the map-popup look (pcl-* classes, already ported into the map-shell SCSS),
// anchored to the dot's projected screen position and re-set every frame by
// the stage render loop (the shell wires `tick()` into the controller's
// onFrame hook — legacy `st3.playTick`).
//
// Stream lifecycle = the live-popup generation-token pattern (gate-1 review):
//  · every openFor()/close() bumps `gen`; an in-flight POST /start that
//    resolves for a stale token releases the worker it just created —
//    UNLESS the proxy says `reused` (v1046: killing an engine auto-run
//    worker forces the 60s backoff revival — /stop NEVER for reused).
//  · close() stops the current worker only when we created it (!reused).
//  · YouTube URLs never touch the engine — muted autoplay embed.
//  · no rtsp → honest «No stream configured»; engine offline (deps.engineBase
//    returns null) → honest «No signal» offline state.
import { CAM_GLYPH_PATH } from './badge-assets';

export interface StageLiveCardDeps {
  /** Engine base URL, or null when the engine is offline/unknown. */
  engineBase: () => string | null;
}

/** The slice of a plan camera element the card needs. */
export interface StageCamLike {
  name?: string;
  rtsp?: string | null;
}

type CardStatus = 'connecting' | 'live' | 'offline';

function esc(s: string): string {
  return String(s == null ? '' : s).replace(
    /[&<>"]/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string)
  );
}

/** legacy YouTube matcher (watch / live / embed / shorts / youtu.be). */
function youtubeId(url: string): string | null {
  const m = url.match(
    /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|live\/|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/
  );
  return m ? m[1] : null;
}

export class StageLiveCard {
  private host: HTMLElement;
  private deps: StageLiveCardDeps;

  private dom: HTMLElement | null = null;
  private project: (() => { x: number; y: number } | null) | null = null;
  /** floor the open card belongs to (cross-floor play: the shell closes the
   *  card on a floor switch ONLY when this mismatches the new floor). */
  private _floor: number | null = null;
  /** generation token — bumped per open AND per close, so any in-flight
   *  /start resolution can detect it went stale. */
  private gen = 0;
  private workerId: string | null = null;
  private workerBase: string | null = null;
  private reused = false;

  constructor(host: HTMLElement, deps: StageLiveCardDeps) {
    this.host = host;
    this.deps = deps;
  }

  /** the floor the currently open card was opened for (null when closed). */
  get floor(): number | null {
    return this._floor;
  }

  /** a card is currently showing. */
  get isOpen(): boolean {
    return !!this.dom;
  }

  /** Open (or re-open) the card for a camera plan element on `floor`.
   *  `project` maps the camera's dot to screen px each frame (null = behind
   *  the camera → hide). */
  openFor(
    camEl: StageCamLike,
    floor: number,
    project: () => { x: number; y: number } | null
  ): void {
    this.close(); // stops a previous stream respecting reused + token
    const myGen = ++this.gen;
    const stale = () => myGen !== this.gen;
    this._floor = floor;
    this.project = project;

    const url = (camEl.rtsp ? String(camEl.rtsp) : '').trim();
    const card = document.createElement('div');
    card.className = 'stage-cam-live';
    const screenInner = url
      ? '<img class="stage-cam-img" alt="">' +
        '<div class="pcl-screen-empty stage-cam-loading">' +
        '<span class="pcl-empty-orb"><i class="ti ti-loader-2 pcl-spin"></i></span>' +
        '<span class="pcl-empty-txt">Connecting to stream…</span></div>'
      : '<div class="pcl-screen-empty">' +
        '<span class="pcl-empty-orb"><i class="ti ti-video-off"></i></span>' +
        '<span class="pcl-empty-txt">No stream configured</span></div>';
    card.innerHTML =
      '<div class="pcl-screen">' +
      screenInner +
      '<div class="pcl-head">' +
      '<span class="pcl-ic"><svg viewBox="4 4 12 12" class="pcl-ic-svg" aria-hidden="true"><path d="' +
      CAM_GLYPH_PATH +
      '" fill="currentColor"/></svg></span>' +
      '<div class="pcl-id-txt"><span class="pcl-name">' +
      esc(camEl.name || 'Camera') +
      '</span></div>' +
      '<button class="pcl-close" data-stagecam-close title="Close"><i class="ti ti-x"></i></button>' +
      '</div>' +
      '<span class="pcl-status pcl-live-corner is-connecting stage-cam-status">' +
      '<span class="pcl-status-dot"></span>' +
      '<span class="pcl-status-txt">' +
      (url ? 'Connecting' : 'No signal') +
      '</span></span>' +
      '</div><span class="stage-cam-arrow"></span>';
    this.host.appendChild(card);
    this.dom = card;
    // close bound on the card itself (not the stage element) — the card and
    // its stop logic always belong to the same open instance (legacy note).
    card
      .querySelector('[data-stagecam-close]')
      ?.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.close();
      });
    this.tick(); // position immediately — don't wait for the next frame

    const setStatus = (state: CardStatus, txt: string) => {
      const pill = card.querySelector('.stage-cam-status');
      const t = card.querySelector('.stage-cam-status .pcl-status-txt');
      if (pill)
        pill.className =
          'pcl-status pcl-live-corner stage-cam-status is-' + state;
      if (t) t.textContent = txt;
    };

    if (!url) {
      setStatus('offline', 'No signal');
      return;
    }

    // YouTube source → muted autoplay embed (no engine worker involved)
    const yt = youtubeId(url);
    if (yt) {
      const scr = card.querySelector('.pcl-screen');
      card.querySelector('.stage-cam-img')?.remove();
      card.querySelector('.stage-cam-loading')?.remove();
      if (scr) {
        const ifr = document.createElement('iframe');
        ifr.className = 'cam-live-yt-frame';
        ifr.setAttribute('frameborder', '0');
        ifr.allow = 'autoplay';
        ifr.src =
          'https://www.youtube.com/embed/' +
          yt +
          '?autoplay=1&mute=1&playsinline=1&modestbranding=1&rel=0';
        scr.insertBefore(ifr, scr.querySelector('.pcl-head'));
      }
      setStatus('live', 'Live');
      return;
    }

    // RTSP → engine MJPEG worker (POST /start → /feed/<id>)
    const base = this.deps.engineBase();
    if (!base) {
      // engine offline — honest signal, no fetch storm
      setStatus('offline', 'No signal');
      const ld = card.querySelector('.stage-cam-loading');
      if (ld)
        ld.innerHTML =
          '<span class="pcl-empty-orb"><i class="ti ti-plug-connected-x"></i></span>' +
          '<span class="pcl-empty-txt">Engine offline</span>';
      return;
    }
    void (async () => {
      try {
        const r = await fetch(base + '/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url }),
        });
        if (!r.ok) throw new Error('start HTTP ' + r.status);
        const data = (await r.json()) as {
          id?: string;
          reused?: boolean;
        } | null;
        if (!data || !data.id) throw new Error('start rejected');
        if (stale()) {
          // user moved on mid-connect — release only a worker WE created
          // (v1046: /stop never for a reused engine worker)
          if (!data.reused) this.stopWorker(base, data.id);
          return;
        }
        this.workerId = data.id;
        this.workerBase = base;
        this.reused = !!data.reused;
        const img = card.querySelector(
          '.stage-cam-img'
        ) as HTMLImageElement | null;
        if (!img) return;
        let shown = false;
        const reveal = () => {
          if (stale() || shown) return;
          shown = true;
          card.querySelector('.stage-cam-loading')?.remove();
          setStatus('live', 'Live');
        };
        img.onload = reveal;
        img.onerror = () => {
          if (!stale() && !shown) setStatus('offline', 'No signal');
        };
        img.src = base + '/feed/' + data.id + '?t=' + Date.now();
        // MJPEG onload is unreliable (live-popup precedent) — reveal anyway
        setTimeout(reveal, 2000);
      } catch {
        if (!stale()) setStatus('offline', 'No signal');
      }
    })();
  }

  /** Reproject the card onto its dot — called by the stage render loop
   *  (legacy `st3.playTick`). Behind the camera → hidden. */
  tick(): void {
    const dom = this.dom;
    if (!dom || !this.project) return;
    const p = this.project();
    if (!p) {
      dom.style.display = 'none';
      return;
    }
    dom.style.display = '';
    dom.style.left = p.x + 'px';
    dom.style.top = p.y + 'px';
  }

  /** Stop the stream (respecting reused + token) and remove the DOM. */
  close(): void {
    this.gen++; // invalidate any in-flight /start
    this.project = null;
    this._floor = null;
    if (this.dom) {
      // blank the MJPEG stream FIRST — removing the <img> from the DOM does
      // NOT drop the multipart connection; the engine keeps pushing frames.
      const img = this.dom.querySelector(
        '.stage-cam-img'
      ) as HTMLImageElement | null;
      if (img) img.src = '';
      try {
        this.dom.remove();
      } catch {
        /* already detached */
      }
      this.dom = null;
    }
    if (this.workerId && this.workerBase && !this.reused)
      this.stopWorker(this.workerBase, this.workerId);
    this.workerId = null;
    this.workerBase = null;
    this.reused = false;
  }

  destroy(): void {
    this.close();
  }

  private stopWorker(base: string, wid: string): void {
    try {
      void fetch(base + '/stop/' + wid, { method: 'POST' });
    } catch {
      /* engine gone — nothing to release */
    }
  }
}
