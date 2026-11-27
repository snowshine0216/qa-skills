// Put a run's ledger cost on the record its skill's own builder made (design-backfill.md T35). Pure.
// The builder keeps every field rule (task id, verdict, facts, evidence); only cost moves: one attempt per stamped
// session (cost_source 'backfill', or 'unavailable' when the session has no usd), the record cost their sum, or
// null when any session is unpriced (attemptRules: then every attempt cost is null too). Steps are the traced
// run-cost steps, plus a '(not recorded)' step for any rest so they sum to the cost, or one '(not recorded)'
// step. context.backfill_from names the ledger rows (';'-joined, 'none' when the run has no ledger row, so the
// record is still recognisably backfill-owned); a run paid by a shared_session record names it in shared_sessions.
import { costSourceOf } from '../../../../../lib/task-metrics/costSource.mjs'
import { SUM_TOLERANCE } from '../../../../../lib/task-metrics/schema.mjs'
import { notRecordedStep, recordStepsOf } from './steps.mjs'

export const HARNESS_UNKNOWN = 'unknown'
export const NO_LEDGER_ROW = 'none'

const sum = (values) => values.reduce((a, b) => a + b, 0)
const sumOrNull = (values) => (values.every(Number.isFinite) ? sum(values) : null)
const seconds = (from, to) => Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 1000))
const unique = (values) => [...new Set(values.filter(Boolean))]

const windowOf = (a, fallback) => {
  const startedAt = a.startedAt ?? a.endedAt ?? fallback
  return { startedAt, endedAt: a.endedAt ?? startedAt }
}

// The builder's attempt kind and outcome when its attempts line up with the sessions; else the last one's outcome.
const shapeOf = (built, count) => (i) => {
  if (built.length === count) return { kind: built[i].kind, outcome: built[i].outcome }
  return { kind: 'session', outcome: i === count - 1 ? built.at(-1)?.outcome ?? 'stopped' : 'stopped' }
}

const attemptsOf = (record, run) => {
  const shape = shapeOf(record.attempts ?? [], run.attempts.length)
  const priced = run.attempts.every((a) => Number.isFinite(a.usd))
  return run.attempts.map((a, i) => {
    const { startedAt, endedAt } = windowOf(a, record.recorded_at)
    return {
      n: i + 1, ...shape(i), started_at: startedAt, ended_at: endedAt, model: a.model ?? 'unknown',
      elapsed_seconds: seconds(startedAt, endedAt), llm_cost_usd: priced ? a.usd : null,
      cost_source: Number.isFinite(a.usd) ? 'backfill' : 'unavailable',
    }
  })
}

const tracedSteps = (raw, cost) => {
  const steps = recordStepsOf(raw)
  if (!steps.every((s) => Number.isFinite(s.llm_cost_usd))) return null
  const rest = cost - sum(steps.map((s) => s.llm_cost_usd))
  if (rest < -SUM_TOLERANCE) return null
  return Math.abs(rest) <= SUM_TOLERANCE ? steps : [...steps, notRecordedStep({ usd: rest, tokens: null })]
}

const stepsOf = (run, cost) => {
  const traced = run.source === 'run-cost' && run.steps?.length > 0
  if (traced && cost === null) return recordStepsOf(run.steps, { unavailable: true })
  const steps = traced ? tracedSteps(run.steps, cost) : null
  return steps ?? [notRecordedStep({ usd: cost, tokens: sumOrNull(run.attempts.map((a) => a.tokens)) })]
}

// The model of the costliest session, else of the first that names one, else the builder's.
const modelOf = (run, fallback) => {
  const named = run.attempts.filter((a) => a.model)
  const costliest = [...named].sort((a, b) => (b.usd ?? -1) - (a.usd ?? -1))[0]
  return costliest?.model ?? fallback
}

const contextOf = (record, run, attempts) => {
  const base = record.context ?? {}
  const from = unique(run.attempts.map((a) => a.from))
  return {
    ...base, ...('session_count' in base ? { session_count: attempts.length } : {}),
    backfill_from: from.length ? from.join(';') : NO_LEDGER_ROW, backfill_source: run.source,
    ...(run.sharedTaskIds.length ? { shared_sessions: run.sharedTaskIds.join(';') } : {}),
  }
}

/** builder record, chosen run (chooseCosts) → a new record carrying the run's ledger cost. */
export const overlayLedgerCost = (record, run) => {
  const attempts = attemptsOf(record, run)
  const cost = sumOrNull(attempts.map((a) => a.llm_cost_usd))
  return {
    ...record, model: modelOf(run, record.model), harness_version: HARNESS_UNKNOWN,
    attempt: attempts.length, attempts, elapsed_seconds: sum(attempts.map((a) => a.elapsed_seconds)),
    llm_cost_usd: cost, llm_cost_source: costSourceOf(attempts), steps: stepsOf(run, cost),
    context: contextOf(record, run, attempts),
  }
}
