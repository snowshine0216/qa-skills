// One session's usage clipped to a task's window (SPEC-plan-run-metrics M2/M3). PURE.
// A session that worked two tasks (two runs, two plan rounds) is split by window, never evenly: each
// usage entry and active interval counts for the task whose window [from, to] holds its timestamp
// (bounds included). A subagent with no entry left in the window belongs to another task and is dropped.
// The session's thinking effort (readSessionUsage) is not windowed: it is carried as is, and absent when unknown.

const listOrNull = (v) => (Array.isArray(v) ? v : null)

const withinOf = (from, to) => {
  const start = Date.parse(from)
  const end = Date.parse(to)
  return (item) => {
    const t = Date.parse(item.ts)
    return t >= start && t <= end
  }
}

const keepOrNull = (list, keep) => (list ? list.filter(keep) : null)

/** stamp ({ startedAt, endedAt }), nowIso → the session's window; an open session ends now. */
export const sessionWindowOf = (stamp, nowIso) => ({ startedAt: stamp.startedAt, endedAt: stamp.endedAt ?? nowIso })

/** ownSessionsOf stamps → those with a start time, sorted by it (a new array). */
export const sessionsInOrder = (stamps) => stamps
  .filter((s) => typeof s.startedAt === 'string')
  .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt))

/**
 * read: readSessionUsage output with transcriptFound true; from/to: ISO window bounds.
 * → { main, active, subagents: [{ task, usage, active }], thinkingEffort?, sessionModel? }, the session usage shape the record builders take.
 */
export const clipSessionUsage = ({ read, from, to }) => {
  const keep = withinOf(from, to)
  const subActive = listOrNull(read.active?.subagents)
  const subagents = (read.subagents ?? []).map((s, i) => ({
    task: s.task ?? null,
    usage: (s.usage ?? []).filter(keep),
    active: keepOrNull(listOrNull(subActive?.[i]), keep),
  }))
  return {
    main: (read.main ?? []).filter(keep),
    active: keepOrNull(listOrNull(read.active?.main), keep),
    subagents: subagents.filter((s) => s.usage.length > 0),
    ...(typeof read.thinkingEffort === 'string' ? { thinkingEffort: read.thinkingEffort } : {}),
    ...(typeof read.sessionModel === 'string' ? { sessionModel: read.sessionModel } : {}),
  }
}
