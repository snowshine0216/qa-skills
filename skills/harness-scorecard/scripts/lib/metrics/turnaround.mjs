// Turnaround metrics (SPEC-by-function §4, METRICS-CATALOG "By function"). Pure.
// Days between two recorded calendar days, units with both dates only (never an estimate).
// Result kind `duration`: median (= value), p75 and n, tooFew below 5 units.
import { catalogEntry } from './catalog.mjs'
import { TOO_FEW_UNITS } from './costSkills.mjs'
import { byLane } from './joins.mjs'
import { partialReasons, requiredError } from './result.mjs'
import { AREVIEW_ORIGIN, GROK_ORIGIN, isOrigin } from '../ledger/origin.mjs'

const day = (value) => (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null)
const daysBetween = (from, to) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000

// Linear-interpolated quantile (type 7) of an ascending list; null when empty.
export const quantile = (sorted, q) => {
  if (sorted.length === 0) return null
  const pos = q * (sorted.length - 1)
  const low = Math.floor(pos)
  return low + 1 < sorted.length ? sorted[low] + (pos - low) * (sorted[low + 1] - sorted[low]) : sorted[low]
}

// { row, days } when both days are recorded and in order; otherwise { row, dropped } with the reason.
const spanUnit = (row, from, to) => {
  const [a, b] = [day(from), day(to)]
  if (!a || !b) return [{ row, dropped: 'missingDate' }]
  return b >= a ? [{ row, days: daysBetween(a, b) }] : [{ row, dropped: 'reversed' }]
}

const UNITS = Object.freeze({
  // The Grok Test Bot's turnaround (its catalog sources are Grok's); automation-review rows are not its.
  'turnaround.hand-verdict': (rows) => byLane(rows, 'pipeline-tc').filter(isOrigin(GROK_ORIGIN))
    .filter((r) => r.facts.inSummary !== false && r.facts.hand).flatMap((r) => spanUnit(r, r.date, r.facts.handAt)),
  // automation-review's (SPEC-verify-areview-cost §4.2): the run's created instant (run.json history) → hand verdict.
  'turnaround.hand-verdict:areview': (rows) => {
    const created = new Map(byLane(rows, 'areview-run').map((r) => [r.facts.runId, r.facts.startedAt]))
    return byLane(rows, 'pipeline-tc').filter(isOrigin(AREVIEW_ORIGIN))
      .filter((r) => r.facts.inSummary !== false && r.facts.hand).flatMap((r) => spanUnit(r, created.get(r.facts.runId), r.facts.handAt))
  },
  'turnaround.fix-merge:fix': (rows) => fixUnits(rows, 'grok'),
  'turnaround.fix-merge:fixdirect': (rows) => fixUnits(rows, 'direct'),
  'turnaround.verify': (rows) => {
    const resolved = new Map(byLane(rows, 'defect').map((d) => [d.id.slice('defect:'.length), d.facts.resolutiondate]))
    // A label date that fell back to the resolution date is a stand-in, not a recorded date.
    const labelAt = (r) => (r.facts.labelDateBasis === 'changelog' ? r.facts.labelAt : null)
    return byLane(rows, 'verify').filter((r) => r.facts.label).flatMap((r) => spanUnit(r, resolved.get(r.id.slice('verify:'.length)), labelAt(r)))
  },
  'turnaround.author-merge': (rows) => byLane(rows, 'author-pr').filter((r) => r.facts.merged === true).flatMap((r) => spanUnit(r, r.date, r.facts.mergedAt)),
})

function fixUnits(rows, origin) {
  return byLane(rows, 'fix').filter((r) => r.facts.origin === origin && r.facts.mergedAt)
    .flatMap((r) => spanUnit(r, (r.facts.attempts ?? [])[0] ?? r.date, r.facts.mergedAt))
}

const stats = (units) => {
  const sorted = units.map((u) => u.days).sort((a, b) => a - b)
  return { median: quantile(sorted, 0.5), p75: quantile(sorted, 0.75), n: sorted.length }
}

// State of a duration result (shared with duration.mjs): error, unavailable with no unit, partial, ok.
export const durationState = (entry, units, ctx) => {
  const error = requiredError(entry, units, ctx.sources)
  if (error) return { state: 'error', reason: error, reasons: [] }
  if (units.length === 0) return { state: 'unavailable', reason: 'NOTHING_TO_MEASURE', reasons: [] }
  const reasons = partialReasons(entry, ctx.sources, ctx.quarantinedInScope ?? 0)
  return { state: reasons.length ? 'partial' : 'ok', reason: null, reasons }
}

const durationMetric = (id) => (rows, ctx) => {
  const entry = catalogEntry(id)
  const candidates = UNITS[id](rows).filter((u) => !ctx.unitFilter || ctx.unitFilter(u.row))
  const units = candidates.filter((u) => u.dropped === undefined)
  const dropped = { missingDate: candidates.filter((u) => u.dropped === 'missingDate').length, reversed: candidates.filter((u) => u.dropped === 'reversed').length }
  const state = durationState(entry, units, ctx)
  const shown = state.state === 'error' ? { median: null, p75: null, n: units.length } : stats(units)
  return {
    metricId: id, kind: entry.kind, ...state, value: shown.median, ...shown, unit: 'd', tooFew: units.length < TOO_FEW_UNITS,
    k: null, pending: null, ci: null, count: null, corrected: 0, lastGood: null, unitCount: units.length, notes: { dropped },
    ...(ctx.includeUnits ? { units: units.map((u) => ({ rowId: u.row.id, hit: null, days: u.days, corrected: false, source: u.row.source, row: u.row })) } : {}),
  }
}

export const TURNAROUND_IDS = Object.freeze(Object.keys(UNITS))
export const TURNAROUND_METRICS = Object.freeze(Object.fromEntries(TURNAROUND_IDS.map((id) => [id, durationMetric(id)])))
