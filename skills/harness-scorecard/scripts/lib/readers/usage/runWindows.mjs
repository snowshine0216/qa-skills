// Run windows of one session (SPEC-verify-areview-cost §4.8). Pure.
// A run (its key: runKeys.mjs, else its run folder) stamped more than once in a session gets one
// window: its earliest start to its latest end; a stamp with no end keeps the window open up to
// `now`. A run with no start holds no usage. Windows are named by their key.

const msOf = (iso) => (typeof iso === 'string' ? Date.parse(iso) : Number.NaN)
const byTime = (a, b) => msOf(a) - msOf(b)
const timesOf = (stamps, field) => stamps.map((s) => s[field]).filter((v) => Number.isFinite(msOf(v))).sort(byTime)

const windowOf = (key, stamps, nowMs) => {
  const startedAt = timesOf(stamps, 'startedAt')[0] ?? null
  const open = stamps.some((s) => !s.endedAt)
  const endedAt = open ? null : timesOf(stamps, 'endedAt').at(-1) ?? null
  return { skill: stamps[0].skill, runDir: stamps[0].runDir, key, startedAt, endedAt, start: msOf(startedAt), end: open ? nowMs : msOf(endedAt) }
}

const keyOf = (run) => run.key ?? run.runDir

// runs: [{ skill, runDir, key?, startedAt, endedAt }] → [{ skill, runDir, key, startedAt, endedAt, start, end }] by key.
export const runWindows = (runs, nowMs) => {
  const groups = runs.reduce((map, r) => new Map(map).set(keyOf(r), [...(map.get(keyOf(r)) ?? []), r]), new Map())
  return [...groups.keys()].sort().map((key) => windowOf(key, groups.get(key), nowMs))
}

const holds = (w, ms) => ms >= w.start && ms <= w.end

// The windows holding the instant (ISO).
export const windowsAt = (iso, windows) => windows.filter((w) => holds(w, msOf(iso)))

// The keys of the runs whose windows hold the instant (ISO).
export const holdersAt = (iso, windows) => windowsAt(iso, windows).map((w) => w.key)

// The keys of the other runs whose windows overlap this one.
export const overlapsOf = (window, windows) => windows
  .filter((w) => w.key !== window.key && w.start <= window.end && w.end >= window.start)
  .map((w) => w.key)
