// Shared values for the run-cost tests: a one-dollar-per-entry rate table and minute-offset times.
export const BASE_MS = Date.parse('2026-11-20T01:00:00.000Z')
export const t = (min) => new Date(BASE_MS + min * 60_000).toISOString()

// Model `m`: $1 per million input tokens, so each default entry costs exactly $1. `x` has no rate.
export const RATES = Object.freeze({ as_of: '2026-01-01', models: { m: { input: 1, output: 0, cache_read: 0, cache_creation: 0 } } })

export const entry = (min, { input = 1_000_000, model = 'm' } = {}) =>
  ({ ts: t(min), model, input, output: 0, cacheRead: 0, cacheCreation: 0 })

export const traceStep = (name, open, close, status = 'ok') =>
  ({ name, openedAt: t(open), closedAt: close === null ? null : t(close), status })

export const run = (runDir, start, end, skill = 'defect-verify') =>
  ({ skill, runDir, startedAt: t(start), endedAt: end === null ? null : t(end) })

// buildRunCost input for one session with two separate overlaps: V1 and V2 share the line at 15
// ($1); AR and FIX share the lines at 115 and 116 ($2); 200 is rest of session. Each run owns one
// more $1 line.
export const V1 = 'defect-verify/BCIN-1/r1'
export const V2 = 'defect-verify/BCIN-2/r2'
export const AR = 'automation-review/20261120T0100Z-lib'
export const FIX = 'automation-review/20261120T0100Z-lib/handoff/fix/case-1'
export const twoOverlaps = () => ({
  runs: [run(V1, 0, 30), run(V2, 10, 40), run(AR, 100, 130, 'automation-review'), run(FIX, 110, 140, 'automation-review-fix')],
  main: [entry(5), entry(15), entry(35), entry(105), entry(115), entry(116), entry(135), entry(200)],
  stepSources: {
    [V1]: { traceSteps: [traceStep('verdict', 0, 30)] }, [V2]: { traceSteps: [traceStep('verdict', 10, 40)] },
    [AR]: { traceSteps: [traceStep('gather', 100, 130)] }, [FIX]: { traceSteps: [traceStep('prepare-fix', 110, 140)] },
  },
})
