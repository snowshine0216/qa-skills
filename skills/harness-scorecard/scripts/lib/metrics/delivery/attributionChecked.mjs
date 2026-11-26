// attribution.checked (SPEC-feature-delivery §5, §5.3, T7). Pure. Units are the sampled attributions of
// every sample of the release (delivery-sample rows, delivery/sampleRows.mjs). The owner's answer
// (facts.attributionCheck, a correction from the "Did <feature> cause <defect>?" card): right = hit,
// wrong = miss, can't tell = left out with its reason, unanswered = pending (asked in Needs your input).
// k / n with the Wilson interval; byMethod = { causation: { k, n }, jira: { k, n } } over the settled
// units; latestSample = { at, answered, total } of the release's newest sample (null without one), for the
// "Check a sample" button. Under a dimension filter only the units of a feature still shown remain.
import { catalogEntry } from '../catalog.mjs'
import { OUTSIDE, answerReason, quoted, splitLeftOut } from '../unitReasons.mjs'
import { ATTRIBUTION_CHECK_FIELD, SAMPLE_LANE, isAnswered, latestSampleRows } from '../../delivery/sampleRows.mjs'
import { base, isCounted, releaseScope, scopeState } from './deliveryResult.mjs'

const CHECKED = 'attribution.checked'
const METHODS = Object.freeze(['causation', 'jira', 'blame'])
const OUTCOME = Object.freeze({
  right: { hit: true, text: 'you answered right' },
  wrong: { hit: false, text: 'you answered wrong' },
  'cant-tell': { hit: OUTSIDE, text: "you could not tell: left out" },
})

const day = (instant) => String(instant).slice(0, 10)

// row: a corrected delivery-sample row → one unit.
export const checkedUnit = (row) => {
  const f = row.facts
  const asked = `Did ${f.featureKey} cause ${f.defectKey}? ${f.method}: ${f.reason ?? 'no reason recorded'} · sample ${day(f.sampleAt)}`
  const detail = { featureKey: f.featureKey, defectKey: f.defectKey, method: f.method, sampleAt: f.sampleAt }
  if (!isAnswered(row)) return { row, hit: null, corrected: false, detail, reason: { code: 'asked', text: `${asked} · asked in Needs your input` } }
  const outcome = OUTCOME[f.attributionCheck]
  const text = `${asked} · ${outcome.text}${quoted(answerReason(row, [ATTRIBUTION_CHECK_FIELD]))}`
  return { row, hit: outcome.hit, corrected: true, detail, reason: { code: f.attributionCheck, text } }
}

const settledBy = (units, method) => {
  const settled = units.filter((u) => u.hit !== null && u.detail.method === method)
  return { k: settled.filter((u) => u.hit).length, n: settled.length }
}

const latestOf = (rows, release) => {
  const latest = latestSampleRows(rows, release)
  if (!latest.length) return null
  return { at: latest[0].facts.sampleAt, answered: latest.filter(isAnswered).length, total: latest.length }
}

const checkedMetric = (rows, ctx) => {
  const scope = releaseScope(rows, ctx)
  const shown = new Set(scope.rows.map((r) => r.facts.key))
  const narrowed = scope.rows.length < scope.total
  const all = rows.filter((r) => r.lane === SAMPLE_LANE && r.facts?.release === scope.release)
    .filter((r) => (narrowed ? shown.has(r.facts.featureKey) : true)).map(checkedUnit)
  const classified = splitLeftOut(all)
  const result = base(catalogEntry(CHECKED), classified, ctx)
  const state = scopeState(scope, ctx.sources, result.n ?? 0)
  const numbers = isCounted(state) ? {} : { value: null, ci: null }
  const byMethod = Object.fromEntries(METHODS.map((m) => [m, settledBy(classified.units, m)]))
  return { ...result, ...state, ...numbers, byMethod: isCounted(state) ? byMethod : null, latestSample: latestOf(rows, scope.release), release: scope.release }
}

export const CHECKED_METRICS = Object.freeze({ [CHECKED]: checkedMetric })
