// Stamps + usage readings → `session-usage` ledger rows (SPEC-stage-2-receipts §4.1–4.2). Pure.
// The row's facts never carry the reading's readAt, so an unchanged session keeps its digest.

export const shanghaiDay = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date(iso))
const keyOf = (s) => `${s.runtime}\u0000${s.sessionId}`
const sortedUnique = (values) => [...new Set(values)].sort()
const timesOf = (stamps, field) => stamps.map((s) => s[field]).filter((t) => typeof t === 'string').sort((a, b) => Date.parse(a) - Date.parse(b))

// Bot evidence with no readable session (evidence.mjs): runs per engine name, shown as
// "runtime not covered: <engine>" (SPEC-by-function §3).
const uncoveredEngines = (stamps) => {
  const runs = stamps.filter((s) => s.runtime === 'unknown' && s.engine)
    .reduce((map, s) => new Map(map).set(s.engine, new Set([...(map.get(s.engine) ?? []), s.runDir])), new Map())
  return [...runs.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([engine, dirs]) => ({ engine, runs: dirs.size }))
}

// → { sessions: [{ runtime, sessionId, stamps }] ordered by runtime then id, unknownRuntimeRuns: [runDir], uncoveredEngines }
export const groupSessions = (stamps) => {
  const known = stamps.filter((s) => s.runtime !== 'unknown')
  const groups = known.reduce((map, s) => new Map(map).set(keyOf(s), [...(map.get(keyOf(s)) ?? []), s]), new Map())
  const sessions = [...groups.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([, group]) => ({ runtime: group[0].runtime, sessionId: group[0].sessionId, stamps: group }))
  return { sessions, unknownRuntimeRuns: sortedUnique(stamps.filter((s) => s.runtime === 'unknown').map((s) => s.runDir)), uncoveredEngines: uncoveredEngines(stamps) }
}

export const notCoveredReading = (runtime, sessionId, costSkipReason) => ({
  runtime, sessionId, status: 'not-covered', costUsd: null, costSource: null, costSkipReason,
  tokens: null, models: [], primaryModel: null, records: null, skipped: null, warnings: [],
  activeMs: null, timeSkipReason: costSkipReason,
})

const byRunDir = (a, b) => (a.runDir < b.runDir ? -1 : a.runDir > b.runDir ? 1 : a.skill < b.skill ? -1 : a.skill > b.skill ? 1 : 0)

const runsOf = (stamps) => {
  const unique = new Map(stamps.map((s) => [`${s.skill}\u0000${s.runDir}`, { skill: s.skill, runDir: s.runDir }]))
  return [...unique.values()].sort(byRunDir)
}

// Grok bot receipts carry the report day of their folder instead of times.
const reportDayOf = (stamps) => sortedUnique(stamps.map((s) => s.reportDay).filter((d) => typeof d === 'string'))[0] ?? null

// Earliest start, else earliest end, else the report day, else the read time.
const dateOf = (stamps, readAt) => {
  const time = timesOf(stamps, 'startedAt')[0] ?? timesOf(stamps, 'endedAt')[0]
  return time ? shanghaiDay(time) : reportDayOf(stamps) ?? shanghaiDay(readAt)
}

export const buildSessionRow = ({ runtime, sessionId, stamps }, reading, readAt) => {
  const { readAt: _readAt, ...usage } = reading
  return {
    id: `session-usage:${runtime}:${sessionId}`, lane: 'session-usage', date: dateOf(stamps, readAt),
    project: null, view: null, job: null, model: reading.primaryModel ?? null,
    facts: {
      ...usage, runs: runsOf(stamps),
      firstStartedAt: timesOf(stamps, 'startedAt')[0] ?? null, lastEndedAt: timesOf(stamps, 'endedAt').at(-1) ?? null,
      ...(reportDayOf(stamps) ? { reportDay: reportDayOf(stamps) } : {}),
    },
    source: { kind: `usage-${runtime}`, ref: `harness-scorecard/cache/usage/${runtime}-${sessionId}.json`, hash: null, readAt },
  }
}
