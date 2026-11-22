// Scheduled automation-review sessions → the usage source's rows (SPEC-verify-areview-cost §4.4). Pure.
// One session never gets two rows: a session whose id already has a `session-usage` row (a stamped A or
// B session) keeps that row and gains facts.scheduled; when that row holds no complete reported total
// (priced from its transcript, a partial report of a resumed process, or no reading at all), the
// session JSON's reported total replaces its cost (costSource 'reported-session-json'; the replaced
// figure is kept as previousCost). A `claude -p` session is one process, so its total is complete.
// A session with no row (a scheduled C or D session never stamps; interactive file and fix runs do)
// gets its own rows (sessionLogNewRows.mjs).
import { newSessionRows, scheduledFacts } from './sessionLogNewRows.mjs'

const rowIdOf = (sessionId) => `session-usage:claude:${sessionId}`
const keyOf = (sessionId) => `claude:${sessionId}`

const hasCompleteReport = (facts) => facts.status === 'reported' && facts.reportedPartial !== true && Number.isFinite(facts.costUsd)
const reportedTotal = (s) => (s.reading.status === 'reported' ? s.reading.costUsd : null)

const PRICED_ONLY = ['rateAsOf', 'reportedPartial', 'reportedFrom', 'firstUsageAt', 'reportedPartialUsd']
const without = (facts, keys) => Object.fromEntries(Object.entries(facts).filter(([k]) => !keys.includes(k)))

const costFields = ({ status, costUsd, costSource, costSkipReason, tokens, models, primaryModel, activeMs, timeSkipReason }) =>
  ({ status, costUsd, costSource, costSkipReason, tokens, models, primaryModel, activeMs, timeSkipReason })

const withReported = (row, s) => ({
  ...row, model: s.reading.primaryModel ?? row.model,
  facts: {
    ...without(row.facts, PRICED_ONLY), ...costFields(s.reading),
    previousCost: { status: row.facts.status ?? null, costUsd: row.facts.costUsd ?? null, costSource: row.facts.costSource ?? null },
  },
})

const mergedRow = (row, s) => {
  const base = hasCompleteReport(row.facts) || reportedTotal(s) === null ? row : withReported(row, s)
  return { ...base, facts: { ...base.facts, scheduled: scheduledFacts(s) } }
}

/** rows: the usage rows read so far; sessions: placed scheduled sessions → { rows, notes: { merged, created } }. */
export const applySessionLogs = ({ rows, sessions, readAt }) => {
  const byId = new Map(sessions.map((s) => [rowIdOf(s.reading.sessionId), s]))
  const ids = new Set(rows.map((r) => r.id))
  const merged = rows.map((r) => (byId.has(r.id) ? mergedRow(r, byId.get(r.id)) : r))
  const created = sessions.filter((s) => !ids.has(rowIdOf(s.reading.sessionId))).flatMap((s) => newSessionRows(s, readAt))
  return {
    rows: [...merged, ...created],
    notes: { merged: rows.filter((r) => byId.has(r.id)).map((r) => r.id), created: created.map((r) => r.id) },
  }
}

/** reported: { 'runtime:sessionId': complete reported USD | null } → the same, a scheduled total filling each gap. */
export const preferScheduled = (reported, sessions) => sessions.reduce((acc, s) => {
  const key = keyOf(s.reading.sessionId)
  const total = reportedTotal(s)
  return Number.isFinite(acc[key]) || total === null ? acc : { ...acc, [key]: total }
}, reported)
