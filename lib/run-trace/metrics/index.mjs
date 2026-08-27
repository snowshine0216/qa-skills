// The metric extractor registry — PURE (pinned by tests/tracePurity.test.mjs).
//
// A REGISTRY rather than a function that returns an object literal, because the
// dashboard reserves every metric row whether or not it has data. Iterating a
// declared list guarantees a field with no source renders `unmeasurable` WITH A
// REASON instead of being quietly absent — the accumulated reasons are the
// instrumentation-gap backlog, which is only visible if nothing may skip itself.
//
// Every metric is computed by CODE, never by an LLM (the plan's tag-derivation
// policy): determinism, because cross-run comparison is otherwise meaningless;
// testability, because a pure extractor is table-testable; and trust, because a
// tool whose job is to say what failed must not invent a failure.
//
// An extractor that throws, or returns anything other than the
// { value, measurable, reason } shape, is rendered unmeasurable naming the
// defect. It cannot take the report down with it and it cannot silently vanish.
import { unmeasurable } from '../schema.mjs'
import { COST_METRICS } from './costMetrics.mjs'
import { LLM_METRICS } from './llmMetrics.mjs'
import { OUTCOME_METRICS } from './outcomeMetrics.mjs'
import { STAGE_METRICS } from './stageMetrics.mjs'
import { TIMING_METRICS } from './timingMetrics.mjs'

export const METRIC_EXTRACTORS = Object.freeze([
  ...STAGE_METRICS,
  ...TIMING_METRICS,
  ...LLM_METRICS,
  ...COST_METRICS,
  ...OUTCOME_METRICS,
])

export const METRIC_IDS = Object.freeze(METRIC_EXTRACTORS.map((extractor) => extractor.id))

function isField(value) {
  return Boolean(value)
    && typeof value === 'object'
    && !Array.isArray(value)
    && typeof value.measurable === 'boolean'
    && 'value' in value
}

function describeError(error) {
  return error instanceof Error ? `${error.name}: ${error.message}` : `non-Error thrown: ${String(error)}`
}

function runExtractor(extractor, context) {
  try {
    const field = extractor.extract(context)
    return isField(field)
      ? field
      : unmeasurable(`extractor ${extractor.id} returned ${JSON.stringify(field) ?? typeof field} instead of a `
        + '{ value, measurable, reason } field, so its result cannot be trusted')
  } catch (error) {
    return unmeasurable(`extractor ${extractor.id} threw: ${describeError(error)}`)
  }
}

/**
 * Pure: `{ [metricId]: { value, measurable, reason } }` for every registered
 * extractor, in registry order.
 *
 * `context` carries the already-reduced views — `stages`, `artifacts`, `errors`,
 * `calls` — so no extractor re-walks the raw trace and no two of them can
 * disagree about what a stage or a call is.
 */
export function extractMetrics(context = {}, extractors = METRIC_EXTRACTORS) {
  return Object.fromEntries(extractors.map((extractor) => [extractor.id, runExtractor(extractor, context)]))
}
