// Result builders for metrics over task-metric rows (taskCostMetrics.mjs, taskFamily.mjs). Pure.
// The state rules are the other metrics': a missing source is an error (SOURCE_NOT_COLLECTED), nothing to
// read is unavailable (never a silent 0), a source that is not ok or a record without a known cost is partial.
import { partialReasons, requiredError } from './result.mjs'

export const NO_TASK_METRICS = 'NO_TASK_METRICS'

const base = (entry) => ({
  metricId: entry.id, kind: entry.kind, state: 'ok', reason: null, reasons: [], value: null, k: null, n: null, pending: null,
  ci: null, count: null, corrected: 0, lastGood: null, unitCount: 0,
})

/** The result when the metric cannot be shown: a missing source, or no records. null when it can. */
export const gate = (entry, units, ctx) => {
  const error = requiredError(entry, units, ctx.sources)
  if (error) return { ...base(entry), state: 'error', reason: error }
  return units.length === 0 ? { ...base(entry), state: 'unavailable', reason: NO_TASK_METRICS } : null
}

/** state and reasons of a shown result; coverage = { k, n, code } adds the coverage reason when k < n. */
export const shownState = (entry, ctx, coverage = null) => {
  const reasons = [...partialReasons(entry, ctx.sources, ctx.quarantinedInScope ?? 0), ...(coverage && coverage.k < coverage.n ? [`${coverage.code}:${coverage.k}/${coverage.n}`] : [])]
  return { state: reasons.length ? 'partial' : 'ok', reasons }
}

export const withBase = (entry, fields) => ({ ...base(entry), ...fields })
