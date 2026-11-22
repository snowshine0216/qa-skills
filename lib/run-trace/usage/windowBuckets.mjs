// Usage entries bucketed into named time windows — PURE.
//
// A window is { name, start, end } with ISO or epoch-ms bounds, both inclusive.
// An entry goes to the window that holds its ts and was opened last (ties go to
// the later window); an entry in no window is outside.
import { costRow } from './usageCost.mjs'

const toMs = (v) => (typeof v === 'number' ? v : Date.parse(v))

// windows here carry numeric start/end.
export function windowIndexFor(ts, windows) {
  const t = Date.parse(ts)
  if (!Number.isFinite(t)) return -1
  return windows.reduce((best, w, i) => {
    if (t < w.start || t > w.end) return best
    return best === -1 || w.start >= windows[best].start ? i : best
  }, -1)
}

// -> { perWindow: entries[][] (one per window), outside: entries[] }
export function bucketByWindow(usage, windows) {
  const buckets = usage.map((e) => windowIndexFor(e.ts, windows))
  const inWindow = (i) => usage.filter((_, j) => buckets[j] === i)
  return { perWindow: windows.map((_, i) => inWindow(i)), outside: inWindow(-1) }
}

// -> { buckets: [{ name, start, end, entries, tokens, byModel, usd }], outside: { entries, tokens, byModel, usd } }
export function bucketUsage({ usage, windows, rates }) {
  const numeric = windows.map((w) => ({ ...w, start: toMs(w.start), end: toMs(w.end) }))
  const { perWindow, outside } = bucketByWindow(usage, numeric)
  const buckets = windows.map((w, i) => ({
    name: w.name, start: w.start, end: w.end, entries: perWindow[i], ...costRow(perWindow[i], rates),
  }))
  return { buckets, outside: { entries: outside, ...costRow(outside, rates) } }
}
