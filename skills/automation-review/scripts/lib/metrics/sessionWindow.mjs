// A scheduled session priced once (SPEC-areview-scheduled "No double count"). Pure.
// A session that also stamped the run has part of its cost on transcript-priced attempts (attribute.mjs): the
// run role prices `review` (review_run) and `judge` / `judge-repair` (failure_triage); the hand role
// `hand-stage` and `hand` / `hand-retry`; the fix role `fix` (script_fix). Attempts carry no session id (the
// contract has no such key), so an attempt belongs to the session when its kind is one its stamp role prices and
// it started inside that stamp's window, widened by the session's own span (start + duration_ms). Such an attempt
// keeps its place, kind and start (so the end-step merge, which matches kind + start, never adds it back) and its
// cost moves to the reported attempt: llm_cost_usd 0, cost_source 'reported'.
import { SUM_TOLERANCE, costSourceOf, totalsOf } from '../../../../../lib/task-metrics/index.mjs'
import { roleOf } from './windows.mjs'

const ROLE_KINDS = Object.freeze({
  review_run: Object.freeze({ run: ['review'], hand: ['hand-stage'], file: ['file'] }),
  failure_triage: Object.freeze({ run: ['judge', 'judge-repair'], hand: ['hand', 'hand-retry'] }),
  script_fix: Object.freeze({ fix: ['fix'] }),
})

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

/** The windows of one session's stamps: [{ role, from, to }] in epoch ms. */
export const sessionSpans = ({ sessionId, startedAt, wallSeconds, stamps }) => {
  const start = Date.parse(startedAt)
  const end = isNum(wallSeconds) ? start + wallSeconds * 1000 : start
  return stamps
    .filter((s) => s?.sessionId === sessionId && roleOf(s) !== null && Number.isFinite(Date.parse(s.startedAt)))
    .map((s) => ({ role: roleOf(s), from: Math.min(start, Date.parse(s.startedAt)), to: Math.max(end, s.endedAt ? Date.parse(s.endedAt) : end) }))
}

const isTranscript = (a) => (a.cost_source ?? 'transcript') === 'transcript'

const fromSession = (taskType, spans) => (a) => {
  const t = Date.parse(a.started_at)
  return isTranscript(a) && spans.some((sp) => (ROLE_KINDS[taskType]?.[sp.role] ?? []).includes(a.kind) && t >= sp.from && t <= sp.to)
}

export const hasSessionTranscript = (record, spans) => record.attempts.some(fromSession(record.task_type, spans))

const nulled = (list) => list.map((x) => ({ ...x, llm_cost_usd: null }))

const sumsTo = (steps, cost) => steps.every((s) => isNum(s.llm_cost_usd))
  && Math.abs(steps.reduce((sum, s) => sum + s.llm_cost_usd, 0) - cost) <= SUM_TOLERANCE

// Steps follow the record: the new step appended; costs null when unavailable; dropped when they cannot sum.
const withSteps = (record, steps, step) => {
  if (!Array.isArray(steps)) return record
  const next = [...steps, ...(step ? [step] : [])]
  if (record.llm_cost_source === 'unavailable') return { ...record, steps: nulled(next) }
  if (sumsTo(next, record.llm_cost_usd)) return { ...record, steps: next }
  const { steps: _dropped, ...rest } = record
  return rest
}

/** The record over new attempts: source from costSourceOf, totals, model of the last attempt, steps kept consistent. */
export const repriced = (record, attempts, { now, step = null }) => {
  const source = costSourceOf(attempts)
  const list = source === 'unavailable' ? nulled(attempts) : attempts
  const base = { ...record, attempts: list, ...totalsOf(list), llm_cost_source: source, model: list.at(-1).model, recorded_at: now }
  return withSteps(base, record.steps, step)
}

/** The record with the session's transcript-priced attempts moved to its reported attempt; the same object when none. */
export const withoutSessionTranscript = (record, spans, now) => {
  const hit = fromSession(record.task_type, spans)
  if (!record.attempts.some(hit)) return record
  const attempts = record.attempts.map((a) => (hit(a) ? { ...a, llm_cost_usd: 0, cost_source: 'reported' } : a))
  return repriced(record, attempts, { now })
}
