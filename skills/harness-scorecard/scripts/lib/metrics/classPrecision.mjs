// areview.script-precision and areview.image-precision (SPEC-scorecard-areview §4 rows 2-3). Pure:
// (tcs, index) → units, over one origin's pipeline rows (pipeline.mjs scopes them).
// A hand verdict here is the normalized one: 'hand-pass' (PASS, or FAIL SCRIPT / ENV: not product)
// hits, 'product' misses, the call's own first, then one on the same TC within 7 days.
// SCRIPT, in order: your answer ('not-real' = the call was right), hand verdicts, a known product
// issue or later product evidence (miss), a script fix green 14 days or a test-changed-only clearance
// (hit). IMAGE: your answer, hand verdicts, then a test-changed-only clearance SUSPENDS the call (left
// out of k, n and pending; only a hand verdict or your answer ends it), then a known product issue or
// later product evidence (miss). "Baseline updated and green" is not a ledger source yet, so an
// IMAGE call is otherwise pending.
import { inheritedHand, knownIssue, nearbyHandVerdict, productEvidence, scriptFixHeld, unit, withSettlement } from './joins.mjs'
import { clearanceTrace, clearanceVerdict, suspendingClearance, testOnlyClearance } from './clearance.mjs'
import { OUTSIDE, reasonFrom, splitLeftOut } from './unitReasons.mjs'

const HAND_HIT = Object.freeze({ 'hand-pass': true, product: false })
const firstCalls = (tcs, triage) => tcs.filter((r) => r.facts.inSummary !== false && r.facts.triage === triage)

const REASONS = Object.freeze({
  SUSPENDED: (ref) => `Suspended: a test-changed-only clearance (${ref}) cannot tell whether this call was right. Only a hand verdict or your answer settles it.`,
})

// Your answer, then the call's own hand verdict, then one within 7 days; null when none decides.
const answeredOrChecked = (row, index) => {
  if (row.verdictOverride) return unit(row, row.verdictOverride === 'not-real')
  if (Object.hasOwn(HAND_HIT, row.facts.hand ?? '')) return withSettlement(unit(row, HAND_HIT[row.facts.hand]), inheritedHand(row))
  const nearby = nearbyHandVerdict(row, index)
  return nearby === null ? null : unit(row, HAND_HIT[nearby])
}

const productLater = (row, index) => knownIssue(row) || productEvidence(row, index) !== null

const scriptUnit = (row, index) => {
  const decided = answeredOrChecked(row, index)
  if (decided) return decided
  if (productLater(row, index)) return unit(row, false)
  if (scriptFixHeld(row, index)) return unit(row, true)
  return clearanceVerdict(row, index) === 'correct-call' ? withSettlement(unit(row, true), clearanceTrace(testOnlyClearance(row, index))) : unit(row, null)
}

const suspendedUnit = (row, c) =>
  withSettlement(unit(row, OUTSIDE, undefined, reasonFrom(REASONS, 'SUSPENDED', c.source.ref)), { ...clearanceTrace(c), suspended: true })

const imageUnit = (row, index) => {
  const decided = answeredOrChecked(row, index)
  if (decided) return decided
  const suspending = suspendingClearance(row, index)
  if (suspending) return suspendedUnit(row, suspending)
  return unit(row, productLater(row, index) ? false : null)
}

export const CLASS_UNITS = Object.freeze({
  'script-precision': (tcs, index) => firstCalls(tcs, 'script').map((r) => scriptUnit(r, index)),
  'image-precision': (tcs, index) => splitLeftOut(firstCalls(tcs, 'image').map((r) => imageUnit(r, index))),
})
