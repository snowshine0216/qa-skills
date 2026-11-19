// areview.script-precision and areview.image-precision (SPEC-scorecard-areview §4 rows 2-3). Pure:
// (tcs, index) → units, over one origin's pipeline rows (pipeline.mjs scopes them).
// SCRIPT reads the normalized hand verdict: 'hand-pass' (PASS, or FAIL SCRIPT / ENV: not product)
// hits, 'product' misses. IMAGE reads the raw Test Bot verdict (owner, Checkpoint E 2026-11-19):
// PASS hits, FAIL SCRIPT and FAIL PRODUCT miss; a row without a raw verdict settles nothing. Either
// way the call's own verdict first, then one on the same TC within 7 days.
// SCRIPT, in order: your answer ('not-real' = the call was right), hand verdicts, a known product
// issue or later product evidence (miss), a script fix green 14 days or a test-changed-only clearance
// (hit). IMAGE: your answer, hand verdicts, then a test-changed-only clearance SUSPENDS the call (left
// out of k, n and pending; only a hand verdict or your answer ends it), then a known product issue or
// later product evidence (miss), then "baseline updated and green" (hit, T22b: the clearance that saw
// the pass says every Spectre shot's baseline was set at or after the failure), else pending.
import { inheritedHand, knownIssue, nearbyHandRow, productEvidence, scriptFixHeld, unit, withSettlement } from './joins.mjs'
import { baselineTrace, baselineUpdatedClearance, clearanceTrace, clearanceVerdict, suspendingClearance, testOnlyClearance } from './clearance.mjs'
import { OUTSIDE, reasonFrom, splitLeftOut } from './unitReasons.mjs'

// A hand reading: a row → true (hit) | false (miss) | undefined (this row's verdict decides nothing).
const NORMALIZED_HIT = Object.freeze({ 'hand-pass': true, product: false })
const RAW_IMAGE_HIT = Object.freeze({ PASS: true, 'FAIL SCRIPT': false, 'FAIL PRODUCT': false })
const normalizedHand = (row) => (Object.hasOwn(NORMALIZED_HIT, row.facts.hand ?? '') ? NORMALIZED_HIT[row.facts.hand] : undefined)
const rawImageHand = (row) => (Object.hasOwn(RAW_IMAGE_HIT, row.facts.handVerdict ?? '') ? RAW_IMAGE_HIT[row.facts.handVerdict] : undefined)
const firstCalls = (tcs, triage) => tcs.filter((r) => r.facts.inSummary !== false && r.facts.triage === triage)

const REASONS = Object.freeze({
  SUSPENDED: (ref) => `Suspended: a test-changed-only clearance (${ref}) cannot tell whether this call was right. Only a hand verdict or your answer settles it.`,
})

// Your answer, then the call's own hand verdict, then one within 7 days, each read by `handHit`;
// null when none decides.
const answeredOrChecked = (row, index, handHit) => {
  if (row.verdictOverride) return unit(row, row.verdictOverride === 'not-real')
  const own = handHit(row)
  if (own !== undefined) return withSettlement(unit(row, own), inheritedHand(row))
  const nearby = nearbyHandRow(row, index)
  const near = nearby ? handHit(nearby) : undefined
  return near === undefined ? null : unit(row, near)
}

const productLater = (row, index) => knownIssue(row) || productEvidence(row, index) !== null

const scriptUnit = (row, index) => {
  const decided = answeredOrChecked(row, index, normalizedHand)
  if (decided) return decided
  if (productLater(row, index)) return unit(row, false)
  if (scriptFixHeld(row, index)) return unit(row, true)
  return clearanceVerdict(row, index) === 'correct-call' ? withSettlement(unit(row, true), clearanceTrace(testOnlyClearance(row, index))) : unit(row, null)
}

const suspendedUnit = (row, c) =>
  withSettlement(unit(row, OUTSIDE, undefined, reasonFrom(REASONS, 'SUSPENDED', c.source.ref)), { ...clearanceTrace(c), suspended: true })

const imageUnit = (row, index) => {
  const decided = answeredOrChecked(row, index, rawImageHand)
  if (decided) return decided
  const suspending = suspendingClearance(row, index)
  if (suspending) return suspendedUnit(row, suspending)
  if (productLater(row, index)) return unit(row, false)
  const accepted = baselineUpdatedClearance(row, index)
  return accepted ? withSettlement(unit(row, true), baselineTrace(accepted)) : unit(row, null)
}

export const CLASS_UNITS = Object.freeze({
  'script-precision': (tcs, index) => firstCalls(tcs, 'script').map((r) => scriptUnit(r, index)),
  'image-precision': (tcs, index) => splitLeftOut(firstCalls(tcs, 'image').map((r) => imageUnit(r, index))),
})
