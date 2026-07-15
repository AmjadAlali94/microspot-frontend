// Worker-timer rAF shim: hidden tabs freeze requestAnimationFrame, which wedges
// Mapbox's event pipeline and the mission sim. A Worker's setInterval is NOT
// throttled in background tabs — it drains queued callbacks while hidden.
// SPA scoping: the legacy standalone page patched rAF for its whole life; here
// install() patches on route enter and uninstall() RESTORES the native rAF
// (robots/DECOMPOSITION.md D1).
let nativeRaf: typeof requestAnimationFrame | null = null;
let worker: Worker | null = null;
let queue: FrameRequestCallback[] = [];
let onVis: (() => void) | null = null;

export function installRafShim(): void {
  if (nativeRaf) return;                       // already installed
  nativeRaf = window.requestAnimationFrame.bind(window);
  const drain = () => {
    const q = queue; queue = [];
    const now = performance.now();
    q.forEach((cb) => { try { cb(now); } catch { /* keep draining */ } });
  };
  (window as any).requestAnimationFrame = (cb: FrameRequestCallback) => {
    if (document.hidden) { queue.push(cb); return 0; }
    return nativeRaf!(cb);
  };
  try {
    const src = 'setInterval(function(){postMessage(0)},33)';
    worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    worker.onmessage = () => { if (document.hidden) drain(); };
  } catch { /* degrade to normal rAF */ }
  onVis = () => { if (!document.hidden) drain(); };
  document.addEventListener('visibilitychange', onVis);
}

export function uninstallRafShim(): void {
  if (!nativeRaf) return;
  (window as any).requestAnimationFrame = nativeRaf;
  nativeRaf = null;
  if (worker) { worker.terminate(); worker = null; }
  if (onVis) { document.removeEventListener('visibilitychange', onVis); onVis = null; }
  queue = [];
}
