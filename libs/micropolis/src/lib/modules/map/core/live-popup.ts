// libs/micropolis/src/lib/modules/map/core/live-popup.ts
// Live camera popup above a pin — pcl-* surveillance card (dashboard.css look).
// Port of dashboard.js _showCamLivePopup/_aiStartYouTube/_camLiveStartRtsp.
// D4 fix: closing stops the engine worker ONLY when we created it (never a
// `reused` worker — v1046). Uses StreamProbeService for start/feed/stop.
import mapboxgl from 'mapbox-gl';
import { StreamProbeService } from '../../shared-module/services/stream-probe.service';
import { EngineDiscoveryService } from '../../shared-module/services/engine-discovery.service';
import { CAM_GLYPH_PATH } from './badge-assets';

export interface LivePopupDeps {
  streamProbe: StreamProbeService;
  engineDiscovery: EngineDiscoveryService;
}

interface CamLite {
  name?: string;
  rtsp?: string | null;
  /** dummy-fleet contract (legacy _noAi, dashboard.js 1342): plain YouTube
   *  iframe, NEVER POST /start — no engine worker/AI/recording can attach. */
  noAi?: boolean;
}

let current: mapboxgl.Popup | null = null;
let worker: string | null = null;
let workerReused = false;
// generation token: every open/close invalidates in-flight /start resolutions
// so a late response can neither cross-wire a newer popup nor leak its worker.
let gen = 0;

function esc(s: string): string {
  return String(s == null ? '' : s).replace(
    /[&<>"]/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string)
  );
}

/** Open the popup for a store camera record above [lng,lat]. */
export function openLivePopup(
  map: mapboxgl.Map,
  deps: LivePopupDeps,
  cam: CamLite,
  lng: number,
  lat: number
): void {
  closeLivePopup();
  const myGen = ++gen;
  const stale = () => myGen !== gen;
  const name = esc(cam.name || 'Camera');
  const url = (cam.rtsp || '').trim();
  const yt = deps.streamProbe.youtubeId(url);

  let screenInner: string;
  if (!url) {
    screenInner =
      '<div class="pcl-screen-empty" id="cam-live-loading"><span class="pcl-empty-orb"><i class="ti ti-video-off"></i></span><span class="pcl-empty-txt">No stream configured</span></div>';
  } else {
    screenInner =
      '<img id="cam-live-img" alt="">' +
      '<div class="pcl-screen-empty" id="cam-live-loading"><span class="pcl-empty-orb"><i class="ti ti-loader-2 pcl-spin"></i></span><span class="pcl-empty-txt">' +
      (yt ? 'Starting stream…' : 'Connecting to stream…') +
      '</span></div>';
  }

  const html =
    '<div class="pcl-screen">' +
    screenInner +
    '<div class="pcl-head"><span class="pcl-ic"><svg viewBox="4 4 12 12" class="pcl-ic-svg" aria-hidden="true"><path d="' +
    CAM_GLYPH_PATH +
    '" fill="currentColor"/></svg></span>' +
    '<div class="pcl-id-txt"><span class="pcl-name">' +
    name +
    '</span></div>' +
    '<button class="pcl-gear" id="cam-live-expand" title="Fullscreen"><i class="ti ti-maximize"></i></button>' +
    '<button class="pcl-close" id="cam-live-close" title="Close"><i class="ti ti-x"></i></button></div>' +
    '<span class="pcl-status is-connecting pcl-live-corner" id="cam-live-status"><span class="pcl-status-dot"></span><span class="pcl-status-txt" id="cam-live-status-txt">Connecting</span></span>' +
    '</div>';

  current = new mapboxgl.Popup({
    closeButton: false,
    closeOnClick: false,
    anchor: 'bottom',
    offset: 18,
    maxWidth: '320px',
    className: 'cam-live-popup-wrap',
  })
    .setLngLat([lng, lat])
    .setHTML(html)
    .addTo(map);

  const setStatus = (state: 'connecting' | 'live' | 'offline') => {
    const pill = document.getElementById('cam-live-status');
    const txt = document.getElementById('cam-live-status-txt');
    if (pill) pill.className = 'pcl-status pcl-live-corner is-' + state;
    if (txt)
      txt.textContent =
        state === 'live'
          ? 'Live'
          : state === 'offline'
          ? 'No signal'
          : 'Connecting';
  };

  setTimeout(() => {
    document
      .getElementById('cam-live-close')
      ?.addEventListener('click', () => closeLivePopup());
    // legacy fullscreen expand (dashboard.js 1278-1285); the settings gear is
    // deferred until the cameras-table/wizard edit entry lands (documented).
    document
      .getElementById('cam-live-expand')
      ?.addEventListener('click', () => {
        const scr = document.querySelector('.cam-live-popup-wrap .pcl-screen');
        if (!scr) return;
        if (document.fullscreenElement) void document.exitFullscreen();
        else if (scr.requestFullscreen) void scr.requestFullscreen();
      });
  }, 0);

  current.on('close', () => {
    // D4 / v1046: never stop a reused worker — only one we created.
    if (worker && !workerReused) deps.streamProbe.stop(worker);
    worker = null;
    workerReused = false;
  });

  if (!url) {
    setStatus('offline');
    return;
  }

  const bindMjpeg = (wid: string, reused: boolean, onDead: () => void) => {
    worker = wid;
    workerReused = reused;
    const img = document.getElementById(
      'cam-live-img'
    ) as HTMLImageElement | null;
    const load = document.getElementById('cam-live-loading');
    if (!img) return;
    let shown = false;
    const reveal = () => {
      if (shown) return;
      shown = true;
      if (load) load.style.display = 'none';
      setStatus('live');
    };
    img.onload = reveal;
    img.onerror = () => {
      if (!shown) onDead();
    };
    img.src = deps.engineDiscovery.url('/feed/' + wid) + '?t=' + Date.now();
    setTimeout(reveal, 2000); // MJPEG onload is unreliable
  };

  if (yt) {
    // legacy _aiStartYouTube: the engine runs YouTube through the AI worker
    // (boxed MJPEG); the raw iframe is only the FALLBACK when it's down.
    const fallbackToIframe = () => {
      if (stale()) return;
      // the AI worker is useless once the iframe takes over — release ours
      // (never a reused one, v1046).
      if (worker && !workerReused) deps.streamProbe.stop(worker);
      worker = null;
      workerReused = false;
      const scr = document.querySelector('.cam-live-popup-wrap .pcl-screen');
      document.getElementById('cam-live-img')?.remove();
      document.getElementById('cam-live-loading')?.remove();
      if (scr && !scr.querySelector('.cam-live-yt-frame')) {
        const ifr = document.createElement('iframe');
        ifr.className = 'cam-live-yt-frame';
        ifr.src =
          'https://www.youtube.com/embed/' +
          yt +
          '?autoplay=1&mute=1&playsinline=1&controls=0&modestbranding=1&rel=0&loop=1&playlist=' +
          yt;
        ifr.setAttribute('frameborder', '0');
        ifr.setAttribute(
          'allow',
          'autoplay; encrypted-media; picture-in-picture'
        );
        ifr.setAttribute('allowfullscreen', '');
        scr.insertBefore(ifr, scr.firstChild);
      }
      setStatus('live');
    };
    if (cam.noAi) {
      // dummy fleet: engine-blind by construction
      fallbackToIframe();
      return;
    }
    void (async () => {
      try {
        const r = await fetch(deps.engineDiscovery.url('/start'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url }),
        });
        if (!r.ok) throw new Error('start HTTP ' + r.status);
        const j = await r.json();
        if (!j || !j.id) throw new Error('start rejected');
        if (stale()) {
          // popup already closed/replaced — release the worker we just made
          if (!j.reused) deps.streamProbe.stop(j.id);
          return;
        }
        bindMjpeg(j.id, !!j.reused, fallbackToIframe);
      } catch {
        fallbackToIframe();
      }
    })();
    return;
  }

  // RTSP → engine MJPEG worker
  const fail = () => {
    if (stale()) return;
    setStatus('offline');
    const load = document.getElementById('cam-live-loading');
    if (load)
      load.innerHTML =
        '<span class="pcl-empty-orb"><i class="ti ti-plug-connected-x"></i></span><span class="pcl-empty-txt">Could not connect</span>';
  };
  void (async () => {
    try {
      const r = await fetch(deps.engineDiscovery.url('/start'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });
      if (!r.ok) throw new Error('proxy HTTP ' + r.status);
      const j = await r.json();
      if (!j || !j.id) throw new Error('no worker id');
      if (stale()) {
        if (!j.reused) deps.streamProbe.stop(j.id);
        return;
      }
      bindMjpeg(j.id, !!j.reused, fail);
    } catch {
      fail();
    }
  })();
}

export function closeLivePopup(): void {
  gen++; // invalidate any in-flight /start for the popup being closed
  if (current) {
    // blank the MJPEG stream FIRST — removing the popup DOM does NOT drop
    // the multipart connection; the engine keeps pushing frames.
    const img = document.getElementById(
      'cam-live-img'
    ) as HTMLImageElement | null;
    if (img) img.src = '';
    try {
      current.remove();
    } catch {
      /* already gone */
    }
    current = null;
  }
}
