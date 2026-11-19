// duration.per-run:areview (SPEC-scorecard-areview §4, T21): wall time per completed automation-review
// run (created → re-rendered, from run.json history), p50 / p90 and n, plus the same per phase (a
// phase recorded twice, like the re-render, is summed within its run). kind `duration` as the
// turnarounds (same quantiles and state rules), in milliseconds. A run that is not complete is pending:
// counted apart, never timed. A complete run without both instants is dropped (notes.dropped). Pure.
import { catalogEntry } from './catalog.mjs'
import { TOO_FEW_UNITS } from './costSkills.mjs'
import { byLane } from './joins.mjs'
import { durationState, quantile } from './turnaround.mjs'

const ID = 'duration.per-run:areview'

const span = (from, to) => Date.parse(to) - Date.parse(from)

const phaseTotals = (phases) => phases.reduce((acc, p) => ({ ...acc, [p.name]: (acc[p.name] ?? 0) + span(p.startedAt, p.endedAt) }), {})

const quantiles = (values) => {
  const sorted = [...values].sort((a, b) => a - b)
  return { p50: quantile(sorted, 0.5), p90: quantile(sorted, 0.9), n: sorted.length }
}

const byPhase = (units) => {
  const totals = units.map((u) => phaseTotals(u.row.facts.phases ?? []))
  const names = [...new Set(totals.flatMap(Object.keys))].sort()
  return Object.fromEntries(names.map((name) => [name, quantiles(totals.filter((t) => Object.hasOwn(t, name)).map((t) => t[name]))]))
}

const timed = (row) => (row.facts.startedAt && row.facts.endedAt ? { row, ms: span(row.facts.startedAt, row.facts.endedAt) } : { row, dropped: 'missingTime' })

const perRun = (rows, ctx) => {
  const entry = catalogEntry(ID)
  const runs = byLane(rows, 'areview-run').filter((r) => !ctx.unitFilter || ctx.unitFilter(r))
  const candidates = runs.filter((r) => r.facts.complete).map(timed)
  const units = candidates.filter((u) => u.dropped === undefined)
  const state = durationState(entry, units, ctx)
  const shown = state.state === 'error' ? { p50: null, p90: null, n: units.length } : quantiles(units.map((u) => u.ms))
  return {
    metricId: ID, kind: entry.kind, ...state, value: shown.p50, median: shown.p50, ...shown, unit: 'ms', tooFew: units.length < TOO_FEW_UNITS,
    pending: runs.filter((r) => !r.facts.complete).length, phases: state.state === 'error' ? {} : byPhase(units),
    k: null, ci: null, count: null, corrected: 0, lastGood: null, unitCount: units.length,
    notes: { dropped: { missingTime: candidates.length - units.length } },
    ...(ctx.includeUnits ? { units: units.map((u) => ({ rowId: u.row.id, hit: null, ms: u.ms, corrected: false, source: u.row.source, row: u.row })) } : {}),
  }
}

export const DURATION_METRICS = Object.freeze({ [ID]: perRun })
