// Shared pieces of the Feature delivery results (SPEC-feature-delivery §5-6, plan D8). Pure.
// A result covers ONE release: the delivery-feature rows whose facts.release is ctx.release (else the
// newest release in the rows; L2: the newest tracked one when ctx.trackedReleases is a list). The page's time span never narrows it (ctx.releaseFilter carries the
// dimension filters only). Its state comes from that release's receipt, delivery@<release>.
import { quantile } from '../turnaround.mjs'
import { buildResult } from '../result.mjs'
import { TOO_FEW_UNITS } from '../costSkills.mjs'
import { newestRelease } from '../../delivery/releases.mjs'
import { deliveryReceiptId } from '../../delivery/sourceIds.mjs'

export const DELIVERY_LANE = 'delivery-feature'

const featureRows = (rows) => rows.filter((r) => r.lane === DELIVERY_LANE)

const isTracked = (tracked) => (release) => !Array.isArray(tracked) || tracked.includes(release)
export const releaseOf = (rows, release, tracked = null) =>
  release ?? newestRelease(featureRows(rows).map((r) => r.facts?.release).filter(isTracked(tracked)))

// → { release, rows: the release's rows after the filter, total: the release's rows before it }
export const releaseScope = (rows, ctx) => {
  const release = releaseOf(rows, ctx.release, ctx.trackedReleases)
  const all = featureRows(rows).filter((r) => r.facts?.release === release)
  const keep = ctx.releaseFilter ?? (() => true)
  return { release, rows: all.filter(keep), total: all.length }
}

const sourceState = ({ release, total }, sources) => {
  // No release asked for and no delivery-feature row at all: the source has given nothing yet.
  if (release === null) return { state: 'error', reason: 'SOURCE_NOT_COLLECTED:delivery', reasons: [] }
  const id = deliveryReceiptId(release)
  const receipt = sources?.get(id)
  if (!receipt && total === 0) return { state: 'error', reason: `SOURCE_NOT_COLLECTED:${id}`, reasons: [] }
  if (receipt?.status === 'error' && total === 0) return { state: 'error', reason: `SOURCE_FAILED:${id}`, reasons: [] }
  if (receipt && receipt.status !== 'ok') return { state: 'partial', reason: null, reasons: [`SOURCE_PARTIAL:${id}`] }
  return { state: 'ok', reason: null, reasons: [] }
}

// Error first, then nothing measured, then the receipt's partial or ok.
const finalState = (source, measured) => {
  if (source.state === 'error') return source
  if (measured === 0) return { state: 'unavailable', reason: 'NOTHING_TO_MEASURE', reasons: source.reasons }
  return source
}

// The release receipt's state, then nothing measured (measured = 0) → unavailable.
export const scopeState = (scope, sources, measured) => finalState(sourceState(scope, sources), measured)
export const isCounted = (state) => state.state === 'ok' || state.state === 'partial'

// The units are already scoped to the release (and its dimension filters), so no unit filter here.
export const base = (entry, { units, leftOut }, ctx) => buildResult(entry, units, { ...ctx, unitFilter: null, sources: new Map() }, leftOut)

const stats = (units) => {
  const sorted = units.filter((u) => u.hit === true).map((u) => u.days).sort((a, b) => a - b)
  return { median: quantile(sorted, 0.5), p75: quantile(sorted, 0.75), n: sorted.length }
}

// classified: { units: [{ row, hit: true (measured, with days) | null (pending), reason }], leftOut }.
export const durationResult = (entry, classified, ctx, scope) => {
  const shown = stats(classified.units)
  const state = finalState(sourceState(scope, ctx.sources), shown.n)
  const numbers = state.state === 'ok' || state.state === 'partial' ? shown : { ...shown, median: null, p75: null }
  return {
    ...base(entry, classified, ctx), ...state, ...numbers, value: numbers.median, k: null, ci: null,
    pending: classified.units.filter((u) => u.hit === null).length, unit: 'd', tooFew: shown.n < TOO_FEW_UNITS, release: scope.release,
  }
}

// classified units: { row, hit: true | false, moves, reason }; count = Σ moves, k = units with a move.
export const countResult = (entry, classified, ctx, scope) => {
  const { units } = classified
  const state = finalState(sourceState(scope, ctx.sources), units.length)
  const counted = state.state === 'ok' || state.state === 'partial'
  return {
    ...base(entry, classified, ctx), ...state, count: counted ? units.reduce((sum, u) => sum + u.moves, 0) : null,
    k: units.filter((u) => u.hit).length, n: units.length, pending: 0, value: null, release: scope.release,
  }
}
