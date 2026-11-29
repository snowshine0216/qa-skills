// Polls GET /api/refresh/progress while a refresh runs and paints the panel under Refresh (plan D4).
// Also picks up a collect started elsewhere (the 09:00 / 15:00 schedule, a terminal) when the page loads.
import { renderRefreshProgress } from './render/refreshProgress.js';

const POLL_MS = 2000;

const fetchProgress = async () => {
  try {
    const res = await fetch('/api/refresh/progress');
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
};

// → { start(own), stop(), check(), clear() }. `panel` is the container element. `onFinished` runs once when
// a collect the page watched but did not start (own = false) leaves the running state, so the page can
// reload; a refresh started here reloads from its own POST result instead.
export const createRefreshProgress = (panel, { onFinished = () => {} } = {}) => {
  let timer = null;
  let sawRunning = false;
  let ownRun = false;
  const paint = (progress) => {
    const html = renderRefreshProgress(progress);
    panel.innerHTML = html;
    panel.hidden = !html;
  };
  const tick = async () => {
    const progress = await fetchProgress();
    if (progress) paint(progress);
    if (progress?.state === 'running') { sawRunning = true; return; }
    if (!sawRunning) return;
    sawRunning = false;
    stop();
    if (!ownRun) onFinished(progress);
  };
  const stop = () => { clearInterval(timer); timer = null; };
  const start = (own = false) => {
    ownRun = own;
    if (timer) return;
    timer = setInterval(tick, POLL_MS);
    tick();
  };
  // On load: start watching only if a collect is already running.
  const check = async () => {
    const progress = await fetchProgress();
    if (progress?.state === 'running' || progress?.state === 'stale') paint(progress);
    if (progress?.state === 'running') start();
  };
  return { start, stop, check, clear: () => paint({ state: 'idle' }) };
};
