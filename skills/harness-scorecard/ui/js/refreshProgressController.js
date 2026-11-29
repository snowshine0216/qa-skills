// Polls GET /api/refresh/progress while a collect runs and paints the panel under Refresh (plan D4).
// Also picks up a collect started elsewhere (the 09:00 / 15:00 schedule, a terminal) when the page loads.
// The decisions are refreshWatch.js (pure); this module only owns the timer and the panel.
import { renderRefreshProgress } from './render/refreshProgress.js';
import { watchStart, watchStep } from './refreshWatch.js';

const POLL_MS = 2000;

const fetchProgress = async () => {
  try {
    const res = await fetch('/api/refresh/progress');
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
};

// → { start(own), stop(), check(), clear() }. `panel` is the container element. `onFinished(snapshot)` runs
// once when a collect the page watched but did not start ends (done, error or stale), so the page can reload;
// a refresh started here (own = true) reloads from its own POST result instead.
export const createRefreshProgress = (panel, { onFinished = () => {} } = {}) => {
  let timer = null;
  let watch = null;
  let generation = 0; // a poll answered after stop() belongs to an old watch and is dropped
  const paint = (snapshot) => {
    const html = renderRefreshProgress(snapshot);
    panel.innerHTML = html;
    panel.hidden = !html;
  };
  const stop = () => { clearInterval(timer); timer = null; watch = null; generation += 1; };
  const tick = async () => {
    const mine = generation;
    const snapshot = await fetchProgress();
    if (mine !== generation || !watch) return;
    const step = watchStep(watch, snapshot);
    watch = step.watch;
    if (step.paint) paint(step.paint);
    if (!step.done) return;
    stop();
    if (step.finished) onFinished(step.finished);
  };
  const start = (own = false) => {
    stop();
    watch = watchStart(own);
    timer = setInterval(tick, POLL_MS);
    tick();
  };
  // On load: watch a collect that is already running; show one that stopped without finishing.
  const check = async () => {
    const snapshot = await fetchProgress();
    if (snapshot?.state === 'stale') paint(snapshot);
    if (snapshot?.state === 'running') start(false);
  };
  return { start, stop, check, clear: () => paint({ state: 'idle' }) };
};
