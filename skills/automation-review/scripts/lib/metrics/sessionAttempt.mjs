// A scheduled session's reported cost as an attempt on the run's records (SPEC-areview-scheduled). Pure.
//   A → `scheduled-analyze` on review_run · B → `hand` on the case's failure_triage (no case: on review_run)
//   C → `file` on review_run             · D → `fix` on the case's script_fix
// Session B runs per run folder (scheduled.sh --run-dir), so the scheduler has no case to pass: without one, B
// prices the run's review_run (T33).
// The attempt is priced from total_cost_usd (cost_source 'reported'; 'unavailable' with a null cost when the JSON
// has no total). Idempotent: the record's context.reported_session_ids (comma-separated; attempts have no session
// id key) names every session already appended, and the same session is never appended twice.
import { appendAttempt } from '../../../../../lib/task-metrics/index.mjs'
import { NO_MODEL, isoOf } from './common.mjs'
import { hasSessionTranscript, repriced, sessionSpans, withoutSessionTranscript } from './sessionWindow.mjs'

export const SESSION_LETTERS = Object.freeze({
  A: Object.freeze({ taskType: 'review_run', kind: 'scheduled-analyze' }),
  B: Object.freeze({ taskType: 'failure_triage', kind: 'hand' }),
  C: Object.freeze({ taskType: 'review_run', kind: 'file' }),
  D: Object.freeze({ taskType: 'script_fix', kind: 'fix' }),
})

/** The task type a session's attempt goes to: the letter's, except B without a case (the run's review_run). */
export const sessionTaskTypeOf = (letter, caseKey) => (letter === 'B' && !caseKey ? 'review_run' : SESSION_LETTERS[letter].taskType)

export const SEEN_KEY = 'reported_session_ids'
const seenOf = (record) => String(record.context?.[SEEN_KEY] ?? '').split(',').filter(Boolean)

const endOf = (startedAt, wallSeconds) => (wallSeconds === null ? startedAt : isoOf(new Date(Date.parse(startedAt) + wallSeconds * 1000)))
const tokenTotal = (t) => (t === null ? null : t.input + t.output + t.cacheRead + t.cacheCreation)

/** The attempt (without n) of a sessionJsonCost result; an unknown wall time is elapsed 0 like attemptOf. */
export const sessionAttemptOf = ({ letter, cost, startedAt }) => ({
  kind: SESSION_LETTERS[letter].kind, started_at: startedAt, ended_at: endOf(startedAt, cost.wallSeconds),
  outcome: cost.isError ? 'error' : 'ok', model: cost.model ?? NO_MODEL, elapsed_seconds: cost.wallSeconds ?? 0,
  llm_cost_usd: cost.usd, cost_source: cost.costSource,
})

const stepOf = (attempt, cost) => ({
  name: attempt.kind, group: 'agent', status: cost.isError ? 'failed' : 'ok', llm_cost_usd: cost.usd,
  tokens: tokenTotal(cost.tokens), ai_seconds: cost.aiSeconds, wall_seconds: cost.wallSeconds, machine_seconds: null,
})

/** → { record, status: 'added' | 'unchanged' }; the input record is never changed. */
export const appendSessionAttempt = ({ record, letter, cost, startedAt, now }) => {
  if (seenOf(record).includes(cost.sessionId)) return { record, status: 'unchanged' }
  const attempt = sessionAttemptOf({ letter, cost, startedAt })
  const { attempts } = appendAttempt(record, attempt)
  const context = { ...(record.context ?? {}), [SEEN_KEY]: [...seenOf(record), cost.sessionId].join(',') }
  return { record: repriced({ ...record, context }, attempts, { now, step: stepOf(attempt, cost) }), status: 'added' }
}

// --case takes a caseKey or the caseId `<runId>:<caseKey>` (what scheduled.sh holds for session D).
const sameCase = (record, caseKey) => caseKey === `${record.run_id}:${record.context?.case_key}` || caseKey === record.context?.case_key

const TARGETS = Object.freeze({
  review_run: () => (r) => r.task_type === 'review_run',
  failure_triage: (caseKey) => (r) => r.task_type === 'failure_triage' && sameCase(r, caseKey),
  script_fix: (caseKey) => (r) => r.task_type === 'script_fix' && sameCase(r, caseKey),
})

const statusOf = (appended, changed) => (appended === 'added' ? 'added' : changed.length > 0 ? 'repriced' : 'unchanged')

/**
 * The run-wide step: the session's transcript-priced attempts in every record move to the reported attempt, which is
 * appended to the letter's record. A session with no reported total keeps its transcript pricing when it has one.
 * @param {{ records: object[] (the run's valid records), letter, caseKey: string|null, cost, startedAt, stamps: object[], now: string }} input
 * @returns {{ status: 'added'|'repriced'|'unchanged'|'transcript-kept'|'no-record', taskId: string|null, changed: object[] }}
 */
export const applySession = ({ records, letter, caseKey, cost, startedAt, stamps, now }) => {
  const target = records.find(TARGETS[sessionTaskTypeOf(letter, caseKey)](caseKey))
  if (!target) return { status: 'no-record', taskId: null, changed: [] }
  const spans = sessionSpans({ sessionId: cost.sessionId, startedAt, wallSeconds: cost.wallSeconds, stamps })
  if (cost.usd === null && records.some((r) => hasSessionTranscript(r, spans))) return { status: 'transcript-kept', taskId: target.task_id, changed: [] }
  const cleaned = cost.usd === null ? records : records.map((r) => withoutSessionTranscript(r, spans, now))
  const appended = appendSessionAttempt({ record: cleaned.find((r) => r.task_id === target.task_id), letter, cost, startedAt, now })
  const next = cleaned.map((r) => (r.task_id === target.task_id ? appended.record : r))
  const changed = next.filter((r, i) => r !== records[i])
  return { status: statusOf(appended.status, changed), taskId: target.task_id, changed }
}
