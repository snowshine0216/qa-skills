// Agent work outside every stamped session (the qa-test-plan rule, shared by the record builders). PURE, no I/O.
// activity: ISO timestamps of agent work (trace record ts, the run's own effort entries' `at`). One outside
// every session window [startedAt, endedAt] means part of the run ran in an unstamped session, so the
// record cost is unavailable: never a silent under-count. Non-timestamp values are ignored.
const timesOf = (activity) => (Array.isArray(activity) ? activity : [])
  .filter((ts) => typeof ts === 'string')
  .map((ts) => Date.parse(ts))
  .filter(Number.isFinite)

const inside = (t) => (s) => Date.parse(s.startedAt) <= t && t <= Date.parse(s.endedAt)

/** → how many activity timestamps no session window holds. */
export const unstampedCount = (sessions, activity) => timesOf(activity).filter((t) => !sessions.some(inside(t))).length

/** → the one unavailable attempt spanning the activity when the run has no stamped session, or null with no activity. */
export const unstampedAttempt = (activity, outcome) => {
  const times = timesOf(activity)
  if (times.length === 0) return null
  const [from, to] = [Math.min(...times), Math.max(...times)]
  return {
    n: 1, kind: 'unstamped', started_at: new Date(from).toISOString(), ended_at: new Date(to).toISOString(), outcome,
    model: 'unknown', elapsed_seconds: Math.round((to - from) / 1000), llm_cost_usd: null, cost_source: 'unavailable',
  }
}
