// What one progress poll means for the Refresh panel (plan D4; review 2026-11-29). Pure.
// watch: { own, sawRunning } — own: this page pressed Refresh, so its POST result does the reload.
// → { watch, paint, done, finished }: paint = the snapshot to draw (null: leave the panel as it is),
// done = stop polling, finished = the snapshot to hand to onFinished (null: nothing to do).
export const watchStart = (own) => ({ own, sawRunning: false });

const SHOWN_AFTER_END = new Set(['stale', 'error']);

export const watchStep = (watch, snapshot) => {
  // A failed poll (network, sleep) says nothing about the collect: keep watching.
  if (!snapshot) return { watch, paint: null, done: false, finished: null };
  if (snapshot.state === 'running') return { watch: { ...watch, sawRunning: true }, paint: snapshot, done: false, finished: null };
  // Before its own collect has written a snapshot, the page still reads the previous run's end state.
  if (watch.own && !watch.sawRunning) return { watch, paint: null, done: false, finished: null };
  const paint = SHOWN_AFTER_END.has(snapshot.state) ? snapshot : { state: 'idle' };
  return { watch, paint, done: true, finished: watch.own ? null : snapshot };
};
