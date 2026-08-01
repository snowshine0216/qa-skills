// Error analysis — PURE (pinned by tests/tracePurity.test.mjs).
//
// A `skipped` STEP IS NOT A HEALTH SIGNAL ON ITS OWN, and this module exists to
// stop the report claiming it is.
//
// S4's confluence enrichment alone emits FOUR distinct `skipped` outcomes —
// already_present, no_seed_url, no_page_id, missing_env — and four `failed`
// ones. "already_present" means the title was already known. "missing_env" means
// an operator has an unset credential. Aggregating on status would report both
// as one number and hide the difference, which is the flat-Excel error the plan
// is a reaction to.
//
// The grouping key is therefore (step name, status, outcome code). The code is
// the reason's LEADING TOKEN, a convention S4 established on purpose so this
// module never has to parse prose. Reasons that carry no code group under a null
// code rather than being force-fitted into one — several converted sites are
// genuinely prose, and manufacturing a code for them would invent a taxonomy
// that does not exist.
import { keyOf } from '../cost-tracker/lifecycle.mjs'

// Lower-case, single word, underscores allowed. Deliberately excludes
// `TypeError:` and `two words:` — an error class name and a prose clause are not
// outcome codes, and admitting them would scatter every raw error into its own
// singleton group.
const OUTCOME_CODE_RE = /^([a-z][a-z0-9_]*):\s/

const rows = (value) => (Array.isArray(value) ? value.filter((row) => row && typeof row === 'object') : [])

/** Pure: the outcome code a reason declares, or null when it declares none. */
export function outcomeCodeOf(reason) {
  if (typeof reason !== 'string') return null
  const match = reason.match(OUTCOME_CODE_RE)
  return match ? match[1] : null
}

function pathKey(record) {
  return JSON.stringify([record.name, record.status, outcomeCodeOf(record.reason)])
}

function groupSteps(traceRecords) {
  const byPath = new Map()

  for (const record of traceRecords) {
    if (record.kind !== 'step' || record.status === 'ok' || !record.name) continue
    const key = pathKey(record)
    const seen = byPath.get(key) ?? {
      step: record.name,
      status: record.status,
      outcome_code: outcomeCodeOf(record.reason),
      count: 0,
      stages: [],
      sample_reason: record.reason ?? null,
      occurrences: [],
    }
    seen.count += 1
    const stageKey = keyOf(record.stage, record.attempt)
    if (!seen.stages.includes(stageKey)) seen.stages.push(stageKey)
    seen.occurrences.push({
      stage: record.stage,
      attempt: record.attempt,
      key: stageKey,
      reason: record.reason ?? null,
    })
    byPath.set(key, seen)
  }

  return [...byPath.values()].sort((left, right) => (
    right.count - left.count
    || left.step.localeCompare(right.step)
    || left.status.localeCompare(right.status)
    || String(left.outcome_code).localeCompare(String(right.outcome_code))
  ))
}

function failedStages(traceRecords) {
  return traceRecords
    .filter((record) => record.kind === 'stage' && record.lifecycle === 'fail')
    .map((record) => ({
      stage: record.stage,
      attempt: record.attempt,
      key: keyOf(record.stage, record.attempt),
      ts: record.ts ?? null,
      error: record.error ?? null,
    }))
}

function gateFailures(traceRecords) {
  return traceRecords
    .filter((record) => record.kind === 'gate' && record.verdict === 'fail')
    .map((record) => ({
      stage: record.stage,
      attempt: record.attempt,
      key: keyOf(record.stage, record.attempt),
      gate: record.gate,
      ts: record.ts ?? null,
      violations: Array.isArray(record.violations) ? [...record.violations] : [],
    }))
}

/**
 * Pure: `{ failed_stages, gate_failures, steps_by_path }`.
 *
 * A failing validator gate is reported here, as an outcome of the run — never as
 * a completeness violation. The gate did its job; the draft did not pass. Those
 * are different findings and completeness.mjs keeps them apart.
 */
export function analyzeErrors({ traceRecords = [] } = {}) {
  const records = rows(traceRecords)
  return {
    failed_stages: failedStages(records),
    gate_failures: gateFailures(records),
    steps_by_path: groupSteps(records),
  }
}
