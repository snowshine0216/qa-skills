// Builds a metric Result with an explicit state (SPEC-ledger-core "State rules"). Pure.
// Units: [{ hit: true | false | null, corrected: boolean }], null = pending.
import { wilson } from '../../../../../lib/stats/wilson.mjs'
import { dedupeCaseUnits } from './caseDedupe.mjs'

const empty = (entry, state, extra) => ({
  metricId: entry.id, kind: entry.kind, state, value: null, k: null, n: null, pending: null,
  ci: null, count: null, corrected: 0, reason: null, reasons: [], lastGood: null, ...extra,
})

// Stages whose truth exists today; a metric from a later stage is `later-stage`.
const BUILT_STAGE = 3

export const requiredError = (entry, units, sources) => {
  const missing = entry.requiredSources.find((id) => !sources.has(id))
  if (missing) return `SOURCE_NOT_COLLECTED:${missing}`
  const failed = entry.requiredSources.find((id) => sources.get(id).status === 'failed')
  return failed && units.length === 0 ? `SOURCE_FAILED:${failed}` : null
}

export const partialReasons = (entry, sources, quarantinedInScope) => [
  ...entry.requiredSources.filter((id) => sources.get(id).status !== 'ok').map((id) => `SOURCE_PARTIAL:${id}`),
  ...entry.optionalSources.filter((id) => !sources.has(id)).map((id) => `OPTIONAL_SOURCE_NOT_COLLECTED:${id}`),
  ...entry.optionalSources.filter((id) => sources.has(id) && sources.get(id).status !== 'ok').map((id) => `SOURCE_PARTIAL:${id}`),
  ...(quarantinedInScope > 0 ? [`QUARANTINED:${quarantinedInScope}`] : []),
]

const rateFields = (units) => {
  const settled = units.filter((u) => u.hit !== null)
  const k = settled.filter((u) => u.hit).length
  const interval = wilson(k, settled.length)
  return {
    k, n: settled.length, pending: units.length - settled.length,
    value: settled.length ? k / settled.length : null,
    ci: interval ? { lower: interval.lower, upper: interval.upper } : null,
  }
}

const answerView = ({ field, to, reason, at }) => ({ field, to, reason, at })
const unitView = (u) => ({
  rowId: u.row?.id ?? null, hit: u.hit, corrected: u.corrected, reason: u.reason ?? null,
  answers: (u.row?.corrections ?? []).map(answerView), notes: u.row?.notes ?? [], source: u.row?.source ?? null, row: u.row ?? null, detail: u.detail ?? null,
  ...(u.settlement ? { settlement: u.settlement } : {}),
})

// A case two pipelines reviewed counts once (caseDedupe.mjs).
const narrowed = (units, ctx) => dedupeCaseUnits(ctx.unitFilter ? units.filter((u) => ctx.unitFilter(u.row)) : units)

// ctx.unitFilter (row → boolean) narrows units AFTER joins; ctx.includeUnits attaches them for trace/breakdown.
// leftOut (SPEC-data-accuracy §4.5): units the metric saw but does not count, each with its reason.
// They never touch k, n or pending, and attach only with includeUnits when the metric gives them.
export const buildResult = (entry, allUnits, ctx, leftOut) => {
  const units = narrowed(allUnits, ctx)
  const base = buildState(entry, units, ctx)
  if (!ctx.includeUnits) return { ...base, unitCount: units.length }
  const left = leftOut ? { leftOut: narrowed(leftOut, ctx).map(unitView) } : {}
  return { ...base, unitCount: units.length, units: units.map(unitView), ...left }
}

// A metric whose truth does not exist yet (e.g. no signed codebook). A later stage or a missing
// source still wins, so the reason shown is the first one in the state rules.
export const buildUnavailable = (entry, reason, ctx) => {
  const base = buildResult(entry, [], ctx)
  if (base.state === 'later-stage' || base.state === 'error') return base
  return { ...base, state: 'unavailable', reason, count: null, value: null }
}

const buildState = (entry, units, { sources, quarantinedInScope = 0 }) => {
  if (entry.stage > BUILT_STAGE) return empty(entry, 'later-stage', { reason: `STAGE_${entry.stage}` })
  const error = requiredError(entry, units, sources)
  if (error) return empty(entry, 'error', { reason: error })
  const corrected = units.filter((u) => u.corrected).length
  const reasons = partialReasons(entry, sources, quarantinedInScope)
  const state = reasons.length ? 'partial' : 'ok'
  if (entry.kind === 'count') return empty(entry, state, { count: units.length, corrected, reasons })
  const fields = rateFields(units)
  if (fields.n === 0) return empty(entry, 'unavailable', { ...fields, corrected, reason: 'NOTHING_TO_MEASURE', reasons })
  return empty(entry, state, { ...fields, corrected, reasons })
}
