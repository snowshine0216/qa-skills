// Delta debugging (Zeller's ddmin, 1-minimal) as a pure planner. The units are 0..size-1 (the reduction units of a
// replay window, in window order) and the whole set is known to reproduce. Given the results so far, ddminNext
// replays the algorithm from the start against that history (a cache: no candidate is ever asked twice) and returns
// the next candidate to test, or the outcome. A candidate is an ascending list of units: order is kept and no unit
// is ever invented. The budget caps the number of tested candidates (one replay session each).
const ASK = Symbol('ask');
const key = units => units.join(',');
const range = size => Array.from({ length: size }, (_, i) => i);
const minus = (c, part) => c.filter(u => !part.includes(u));

// n chunks of (nearly) equal size, in order.
function split(c, n) {
  return Array.from({ length: n }, (_, i) => c.slice(Math.floor((i * c.length) / n), Math.floor(((i + 1) * c.length) / n)));
}

// One ddmin round on (c, n): reduce to a subset, else to a complement, else double the granularity, else done.
function round(c, n, look) {
  if (c.length < 2) return { done: true };
  const parts = split(c, n);
  const tries = [...parts.map(part => [part, 2]), ...parts.map(part => [minus(c, part), Math.max(n - 1, 2)])];
  for (const [candidate, nextN] of tries) {
    const seen = look(candidate);
    if (seen === ASK) return { ask: candidate };
    if (seen) return { next: [candidate, nextN] };
  }
  return n < c.length ? { next: [c, Math.min(c.length, 2 * n)] } : { done: true };
}

// history: [{ units, reproduced }]. Returns { done: false, candidate } or
// { done: true, final, oneMinimal, budgetExhausted, tested }.
export function ddminNext(size, history, { budget = Infinity } = {}) {
  const cache = new Map(history.map(h => [key(h.units), h.reproduced === true]));
  const look = candidate => (cache.has(key(candidate)) ? cache.get(key(candidate)) : ASK);
  const finish = (final, oneMinimal) => ({ done: true, final, oneMinimal, budgetExhausted: !oneMinimal, tested: cache.size });
  let c = range(size);
  let n = 2;
  for (;;) {
    const r = round(c, n, look);
    if (r.done) return finish(c, true);
    if (r.ask) return cache.size >= budget ? finish(c, false) : { done: false, candidate: r.ask };
    [c, n] = r.next;
  }
}
