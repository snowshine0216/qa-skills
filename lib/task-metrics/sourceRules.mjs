// Record rules that depend on the cost source or the task type (SPEC-contract-ext C1). Pure.
//   - a backfill record names the ledger row it came from (context.backfill_from);
//   - when every attempt names its cost_source, the record's source is costSourceOf(attempts);
//   - a shared_session lists the runs it paid for (context.shared_runs, shared_run_count >= 2).
import { costSourceOf } from './costSource.mjs'
import { isPlainObject } from './checks.mjs'
import { COST_BACKFILL, SHARED_SESSION } from './schema.mjs'

const contextOf = (record) => (isPlainObject(record.context) ? record.context : {})
const nonEmpty = (v) => typeof v === 'string' && v !== ''

const backfillErrors = (record) => (record.llm_cost_source === COST_BACKFILL && !nonEmpty(contextOf(record).backfill_from)
  ? ['context.backfill_from: is required when llm_cost_source is backfill'] : [])

const attemptSourceErrors = (record) => {
  const attempts = Array.isArray(record.attempts) ? record.attempts : []
  if (attempts.length === 0 || !attempts.every((a) => isPlainObject(a) && 'cost_source' in a)) return []
  const expected = costSourceOf(attempts)
  return record.llm_cost_source === expected ? [] : [`llm_cost_source: must be ${expected} for these attempts`]
}

const sharedSessionErrors = (record) => {
  if (record.task_type !== SHARED_SESSION) return []
  const ctx = contextOf(record)
  return [
    ...(nonEmpty(ctx.shared_runs) ? [] : ['context.shared_runs: is required for a shared_session']),
    ...(Number.isInteger(ctx.shared_run_count) && ctx.shared_run_count >= 2 ? [] : ['context.shared_run_count: must be an integer of at least 2 for a shared_session']),
  ]
}

export const sourceErrors = (record) => [...backfillErrors(record), ...attemptSourceErrors(record), ...sharedSessionErrors(record)]
