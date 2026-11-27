// cost.total:<function> and time.active-total:<function> (SPEC-by-function §3-4, SPEC-records-only). Pure.
// Every function with skill keys sums its task-metric records (taskTotals.mjs, T37). Formal verification has
// no skill keys (qa-test-plan stays New feature test's, so no Spend moves), so it has no records of its own:
// its totals are unavailable with NO_SKILL_KEYS once the taskmetrics source is read (T41; they were
// NO_SESSIONS while the session rows were read). Feature delivery is release-scoped and has no totals at all.
import { catalogEntry } from './catalog.mjs'
import { FUNCTIONS, isReleaseScoped } from './functions.mjs'
import { requiredError } from './result.mjs'
import { withBase } from './taskResult.mjs'
import { hasTaskSource, taskOnlyTotal } from './taskTotals.mjs'

export const NO_SKILL_KEYS = 'NO_SKILL_KEYS'
const MEASURES = Object.freeze(['cost.total', 'time.active-total'])

// A function with no skill keys: nothing it could sum. A source not collected is still an error.
const noSkillTotal = (metric, fn) => (_rows, ctx) => {
  const entry = catalogEntry(`${metric}:${fn.id}`)
  const error = requiredError(entry, [], ctx.sources)
  return withBase(entry, error ? { state: 'error', reason: error } : { state: 'unavailable', reason: NO_SKILL_KEYS, k: 0, n: 0 })
}

export const totalMetricFor = (metric, fn) => (hasTaskSource(fn) ? taskOnlyTotal(metric, fn) : noSkillTotal(metric, fn))

export const TOTAL_METRICS = Object.freeze(Object.fromEntries(FUNCTIONS.filter((fn) => !isReleaseScoped(fn)).flatMap((fn) =>
  MEASURES.map((metric) => [`${metric}:${fn.id}`, totalMetricFor(metric, fn)]))))

export const TOTAL_IDS = Object.freeze(Object.keys(TOTAL_METRICS))
