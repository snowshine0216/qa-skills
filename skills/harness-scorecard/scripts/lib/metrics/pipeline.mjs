// Pipeline metrics (METRICS-CATALOG §3): areview.* / areviewhand.* score automation-review rows
// (facts.origin 'areview') with the Grok bots' review.* / hand.* / fallback definitions (the Grok
// metrics are removed, SPEC-verify-areview-cost §4.2, D6). A family sees only automation-review
// pipeline-tc rows; the evidence lanes (fix, defect, clearance) are shared. areview.script-precision and
// areview.image-precision (classPrecision.mjs), areview.field-completeness and areview.rule-share
// (areview.mjs) and areviewhand.blocked-by-scope (areviewHand.mjs) have no Grok twin. Pure: (rows, ctx) → Result.
// Review metrics count failed TCs from the daily summaries only; hand-only rows (a hand verdict
// with no summary row, facts.inSummary === false) count for the hand metrics.
// areview.coverage and areview.fallback leave out MultiJob parent rows (rule R-NA-MULTIJOB: their
// failures are their children's); a MultiJob row classed ENV (R-ENV-TRIGGER) stays counted.
// areview.fallback also leaves out IMAGE first calls (a baseline update is the owner's job)
// (SPEC-areview-metric-fixes asks 1-2).
// facts.triage is the first call; a later hand revision on the review page (facts.finalTriage) proves
// that first call false: to possible-prod = a missed product issue, away from it = a false prod call.
import { catalogEntry } from './catalog.mjs'
import { buildResult } from './result.mjs'
import { genuineness } from './genuineness.mjs'
import { byLane, daysAfter, defectForTc, indexRows, knownIssue, nearbyHandVerdict, productEvidence, revisedFromProd, scriptFixHeld, unit, inheritedHand, withSettlement } from './joins.mjs'
import { clearanceTrace, testOnlyClearance } from './clearance.mjs'
import { CLASS_UNITS } from './classPrecision.mjs'
import { AREVIEW_UNITS } from './areview.mjs'
import { SCOPE_UNITS, executorView } from './areviewHand.mjs'
import { AREVIEW_ORIGIN, originOf } from '../ledger/origin.mjs'
import { OUTSIDE, reasonFrom, splitLeftOut } from './unitReasons.mjs'

const CONCLUSIVE = ['product', 'hand-pass']
const JUDGED_TRIAGE = ['possible-prod', 'script', 'image', 'env'] // catalog: "first classed script, false alarm or env"

const inSummary = (tcs) => tcs.filter((r) => r.facts.inSummary !== false)

// The rows one origin's family sees: its own pipeline-tc rows plus every other lane.
const scoped = (rows, origin) => {
  const own = rows.filter((r) => r.lane !== 'pipeline-tc' || originOf(r) === origin)
  return { tcs: byLane(own, 'pipeline-tc'), index: indexRows(own) }
}

// Owner correction, then the call's own conclusive hand verdict, then a conclusive hand verdict on
// the same TC within 7 days, then a known product issue (correct; a KNOWN skip only cites an
// earlier verdict, so a real check nearby outranks it) (both owner 2026-11-16), then a later page
// revision away from prod (false), then later evidence (owner 2026-11-15): a Fix Bot bounce or a
// real defect naming the TC within 30 days proves product; a script fix that stayed green, or beside
// it a test-changed-only clearance on the call (SPEC-scorecard-areview §2), proves a false prod call.
// An inherited sibling hand verdict (automation-review) settles like the call's own, flagged in --trace.
const precisionUnit = (row, index) => {
  if (row.verdictOverride) return unit(row, row.verdictOverride === 'real')
  if (CONCLUSIVE.includes(row.facts.hand)) return withSettlement(unit(row, row.facts.hand === 'product'), inheritedHand(row))
  const nearby = nearbyHandVerdict(row, index)
  if (nearby !== null) return unit(row, nearby === 'product')
  if (knownIssue(row)) return unit(row, true)
  if (revisedFromProd(row)) return unit(row, false)
  if (productEvidence(row, index) !== null) return unit(row, true)
  if (scriptFixHeld(row, index)) return unit(row, false)
  const cleared = testOnlyClearance(row, index)
  return cleared ? withSettlement(unit(row, false), clearanceTrace(cleared)) : unit(row, null)
}

const prodCalls = (tcs) =>
  inSummary(tcs).filter((r) => r.facts.triage === 'possible-prod' && (r.facts.hand !== 'fallback' || revisedFromProd(r)))

const originUnits = (rows, origin) => {
  const { tcs, index } = scoped(rows, origin)
  return prodCalls(tcs).map((r) => precisionUnit(r, index))
}

// Every automation-review possible-prod first call with its settlement (hit null = nobody settled it
// yet). Shared by areview.prod-precision, areview.unchecked-prod and the review queue.
export const prodCallUnits = (rows) => originUnits(rows, AREVIEW_ORIGIN)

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

const REASONS = Object.freeze({
  MULTIJOB_PARENT: () => "MultiJob parent: its failures are its children's, left out",
  IMAGE_CALL: () => "IMAGE call: a baseline update is the owner's, not the pipeline's, left out",
})
const leftOutUnit = (row, code) => unit(row, OUTSIDE, undefined, reasonFrom(REASONS, code))
// Left NOT ASSESSED by the MultiJob rule; an owner-reclassed row keeps the rule id but is a call now.
const isMultiJobParent = (row) => row.facts.rule === 'R-NA-MULTIJOB' && row.facts.triage === 'not-assessed'

// Failed TCs with MultiJob parents left out; leaveOut(row) → a further left-out code or null.
const failedTcUnits = (tcs, hitOf, leaveOut = () => null) => splitLeftOut(inSummary(tcs).map((r) => {
  const code = isMultiJobParent(r) ? 'MULTIJOB_PARENT' : leaveOut(r)
  return code ? leftOutUnit(r, code) : unit(r, hitOf(r))
}))

// name → (tcs, index, ctx) → units, for one origin.
const REVIEW_UNITS = Object.freeze({
  coverage: (tcs) => failedTcUnits(tcs, (r) => r.facts.triage !== 'not-assessed'),
  'prod-precision': (tcs, index) => prodCalls(tcs).map((r) => precisionUnit(r, index)),
  'unchecked-prod': (tcs, index, ctx) => prodCalls(tcs).map((r) => uncheckedUnit(precisionUnit(r, index), ctx.asOf)),
  'prod-recall-observed': (tcs, index) => productIssues(tcs, index).map((r) => unit(r, r.facts.triage === 'possible-prod')),
  misclassified: (tcs, index) => productIssues(tcs, index).map((r) => unit(r, r.facts.triage !== 'possible-prod')),
})

const HAND_UNITS = Object.freeze({
  conclusive: (tcs) => tcs.filter((r) => r.facts.hand !== null).map((r) => unit(r, CONCLUSIVE.includes(r.facts.hand))),
  'product-precision': (tcs, index) => tcs.filter((r) => r.facts.hand === 'product').map((r) => unit(r, defectHit(r, index))),
  // Population: hand-checked TCs later proven product (an override decides membership only).
  'product-recall-observed': (tcs, index) =>
    tcs.filter((r) => r.facts.hand !== null && productEvidence(r, index) !== null).map((r) => unit(r, r.facts.hand === 'product')),
})

const FALLBACK_UNITS = Object.freeze({
  fallback: (tcs) => failedTcUnits(tcs, (r) => r.facts.hand === 'fallback' || r.facts.triage === 'not-assessed',
    (r) => (r.facts.triage === 'image' ? 'IMAGE_CALL' : null)),
})

// A units function returns units, or { units, leftOut } when it leaves calls out (image-precision's
// suspended calls, coverage's and fallback's MultiJob parents); the result then also counts the
// suspended ones that pass the filters.
const counted = (out) => (Array.isArray(out) ? { units: out, leftOut: null } : out)
const suspendedCount = (leftOut, ctx) =>
  leftOut.filter((u) => u.reason?.code === 'SUSPENDED' && (!ctx.unitFilter || ctx.unitFilter(u.row))).length

// One metric per name, id `<prefix>.<name>`.
// `view` maps each pipeline row before the units see it (areviewhand.*: the executor's verdict).
const family = (units, prefix, origin, names, view = null) => Object.fromEntries(names.map((name) => {
  const id = `${prefix}.${name}`
  const metric = (rows, ctx) => {
    const { tcs, index } = scoped(rows, origin)
    const { units: own, leftOut } = counted(units[name](view ? tcs.map(view) : tcs, index, ctx))
    if (!leftOut) return buildResult(catalogEntry(id), own, ctx)
    return { ...buildResult(catalogEntry(id), own, ctx, leftOut), suspended: suspendedCount(leftOut, ctx) }
  }
  return [id, metric]
}))

const REVIEW_NAMES = Object.keys(REVIEW_UNITS)
// SPEC-scorecard-areview §4 (approved); product-recall-observed: owner answer 5 to Checkpoint E (T22c).
const AREVIEW_HAND_NAMES = ['conclusive', 'product-precision', 'product-recall-observed']

export const PIPELINE_METRICS = Object.freeze({
  ...family(REVIEW_UNITS, 'areview', AREVIEW_ORIGIN, REVIEW_NAMES),
  ...family(CLASS_UNITS, 'areview', AREVIEW_ORIGIN, Object.keys(CLASS_UNITS)),
  ...family(AREVIEW_UNITS, 'areview', AREVIEW_ORIGIN, Object.keys(AREVIEW_UNITS)),
  // areview.fallback (SPEC-verify-areview-cost §4.2): the Grok fallback over the call's own (executor's) hand check.
  ...family(FALLBACK_UNITS, 'areview', AREVIEW_ORIGIN, ['fallback'], executorView),
  ...family(HAND_UNITS, 'areviewhand', AREVIEW_ORIGIN, AREVIEW_HAND_NAMES, executorView),
  ...family(SCOPE_UNITS, 'areviewhand', AREVIEW_ORIGIN, Object.keys(SCOPE_UNITS), executorView),
})
