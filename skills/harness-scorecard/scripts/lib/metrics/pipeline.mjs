// Grok pipeline metrics (METRICS-CATALOG §3 "Grok pipeline"). Pure: (rows, ctx) → Result.
// Review Bot and fallback metrics count failed TCs from the daily summaries only; hand-only rows
// (a hand verdict with no summary row, facts.inSummary === false) count for the Test Bot metrics.
// facts.triage is the first call; a later hand revision on the review page (facts.finalTriage) proves
// that first call false: to possible-prod = a missed product issue, away from it = a false prod call.
import { catalogEntry } from './catalog.mjs'
import { buildResult } from './result.mjs'
import { genuineness } from './genuineness.mjs'
import { byLane, daysAfter, defectForTc, indexRows, knownIssue, nearbyHandVerdict, productEvidence, revisedFromProd, scriptFixHeld, unit } from './joins.mjs'

const CONCLUSIVE = ['product', 'hand-pass']
const JUDGED_TRIAGE = ['possible-prod', 'script', 'image', 'env'] // catalog: "first classed script, false alarm or env"

const metric = (id, toUnits) => (rows, ctx) => buildResult(catalogEntry(id), toUnits(byLane(rows, 'pipeline-tc'), indexRows(rows)), ctx)
const inSummary = (tcs) => tcs.filter((r) => r.facts.inSummary !== false)

// Owner correction, then the call's own conclusive hand verdict, then a conclusive hand verdict on
// the same TC within 7 days, then a known product issue (correct; a KNOWN skip only cites an
// earlier verdict, so a real check nearby outranks it) (both owner 2026-11-16), then a later page
// revision away from prod (false), then later evidence (owner 2026-11-15): a Fix Bot bounce or a
// real defect naming the TC within 30 days proves product; a script fix that stayed green proves
// a false prod call.
const precisionUnit = (row, index) => {
  if (row.verdictOverride) return unit(row, row.verdictOverride === 'real')
  if (CONCLUSIVE.includes(row.facts.hand)) return unit(row, row.facts.hand === 'product')
  const nearby = nearbyHandVerdict(row, index)
  if (nearby !== null) return unit(row, nearby === 'product')
  if (knownIssue(row)) return unit(row, true)
  if (revisedFromProd(row)) return unit(row, false)
  if (productEvidence(row, index) !== null) return unit(row, true)
  return unit(row, scriptFixHeld(row, index) ? false : null)
}

const prodCalls = (tcs) =>
  inSummary(tcs).filter((r) => r.facts.triage === 'possible-prod' && (r.facts.hand !== 'fallback' || revisedFromProd(r)))

// Every possible-prod first call with its settlement (hit null = nobody settled it yet). Shared by
// review.prod-precision, the review.unchecked-prod guardrail and the review queue.
export const prodCallUnits = (rows) => {
  const index = indexRows(rows)
  return prodCalls(byLane(rows, 'pipeline-tc')).map((r) => precisionUnit(r, index))
}

// Guardrail (owner 2026-11-15): calls at least 2 days old that are still unsettled; younger calls
// are pending (the Test Bot gets two days).
export const UNCHECKED_AFTER_DAYS = 2
const uncheckedUnit = (u, asOf) =>
  (daysAfter(u.row.date, asOf) < UNCHECKED_AFTER_DAYS ? { ...u, hit: null } : { ...u, hit: u.hit === null })

// Proven product issues whose triage class can be judged; known issues are excluded.
const productIssues = (tcs, index) =>
  inSummary(tcs).filter((r) => JUDGED_TRIAGE.includes(r.facts.triage) && !r.facts.known && productEvidence(r, index) !== null)

const defectHit = (row, index) => {
  const defect = defectForTc(row, index)
  const verdict = defect ? genuineness(defect) : 'pending'
  return verdict === 'real' ? true : verdict === 'not-real' ? false : null
}

export const PIPELINE_METRICS = Object.freeze({
  'review.coverage': metric('review.coverage', (tcs) => inSummary(tcs).map((r) => unit(r, r.facts.triage !== 'not-assessed'))),
  'review.prod-precision': metric('review.prod-precision', (tcs, index) =>
    prodCalls(tcs).map((r) => precisionUnit(r, index))),
  'review.unchecked-prod': (rows, ctx) =>
    buildResult(catalogEntry('review.unchecked-prod'), prodCallUnits(rows).map((u) => uncheckedUnit(u, ctx.asOf)), ctx),
  'review.prod-recall-observed': metric('review.prod-recall-observed', (tcs, index) =>
    productIssues(tcs, index).map((r) => unit(r, r.facts.triage === 'possible-prod'))),
  misclassified: metric('misclassified', (tcs, index) =>
    productIssues(tcs, index).map((r) => unit(r, r.facts.triage !== 'possible-prod'))),
  'hand.conclusive': metric('hand.conclusive', (tcs) =>
    tcs.filter((r) => r.facts.hand !== null).map((r) => unit(r, CONCLUSIVE.includes(r.facts.hand)))),
  'hand.product-precision': metric('hand.product-precision', (tcs, index) =>
    tcs.filter((r) => r.facts.hand === 'product').map((r) => unit(r, defectHit(r, index)))),
  // Population: hand-checked TCs later proven product (an override decides membership only).
  'hand.product-recall-observed': metric('hand.product-recall-observed', (tcs, index) =>
    tcs.filter((r) => r.facts.hand !== null && productEvidence(r, index) !== null).map((r) => unit(r, r.facts.hand === 'product'))),
  fallback: metric('fallback', (tcs) => inSummary(tcs).map((r) => unit(r, r.facts.hand === 'fallback' || r.facts.triage === 'not-assessed'))),
})
