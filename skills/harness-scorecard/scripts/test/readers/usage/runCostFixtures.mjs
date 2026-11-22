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
