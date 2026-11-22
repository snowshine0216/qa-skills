// Run windows of one session (SPEC-verify-areview-cost §4.8). Pure.
// A run stamped more than once in a session gets one window: its earliest start to its latest end;
// a stamp with no end keeps the window open up to `now`. A run with no start holds no usage.

const msOf = (iso) => (typeof iso === 'string' ? Date.parse(iso) : Number.NaN)
const byTime = (a, b) => msOf(a) - msOf(b)
const timesOf = (stamps, field) => stamps.map((s) => s[field]).filter((v) => Number.isFinite(msOf(v))).sort(byTime)

const windowOf = (runDir, stamps, nowMs) => {
  const startedAt = timesOf(stamps, 'startedAt')[0] ?? null
  const open = stamps.some((s) => !s.endedAt)
  const endedAt = open ? null : timesOf(stamps, 'endedAt').at(-1) ?? null
  return { skill: stamps[0].skill, runDir, startedAt, endedAt, start: msOf(startedAt), end: open ? nowMs : msOf(endedAt) }
}

// runs: [{ skill, runDir, startedAt, endedAt }] → [{ skill, runDir, startedAt, endedAt, start, end }] by runDir.
export const runWindows = (runs, nowMs) => {
  const groups = runs.reduce((map, r) => new Map(map).set(r.runDir, [...(map.get(r.runDir) ?? []), r]), new Map())
  return [...groups.keys()].sort().map((runDir) => windowOf(runDir, groups.get(runDir), nowMs))
}

const holds = (w, ms) => ms >= w.start && ms <= w.end

// The run folders whose windows hold the instant (ISO).
export const holdersAt = (iso, windows) => windows.filter((w) => holds(w, msOf(iso))).map((w) => w.runDir)

// The other run folders whose windows overlap this one.
export const overlapsOf = (window, windows) => windows
  .filter((w) => w.runDir !== window.runDir && w.start <= window.end && w.end >= window.start)
  .map((w) => w.runDir)
