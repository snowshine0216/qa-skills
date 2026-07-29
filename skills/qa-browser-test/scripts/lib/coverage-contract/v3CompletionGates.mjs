// skills/qa-browser-test/scripts/lib/coverage-contract/v3CompletionGates.mjs
// What a v3 run must satisfy before the execution stage may finish, split out of
// coverage-contract/v3ExecutionDispatch.mjs's runV3Execution under the qa-browser-test
// size ratchet.
//
// Each throw is an operator-facing DIAGNOSIS of a stuck run, not a generic failure —
// which of the three fires tells the operator what to go and do. They were asserted
// nowhere before test/coverage-contract/v3ExecutionDispatchOrdering.test.mjs; only the
// gates one had coverage, via pipeline/gateWaiverStage.test.mjs.
//
// The "non-terminal units but none are runnable" diagnosis MOVED OUT to v3IdleDispatch.mjs
// under #472 and is deliberately not duplicated here. runV3Execution now calls
// classifyIdleDispatch first, off the same view and journal this function's `completion`
// is aggregated from, so any state that would have tripped a `!complete` check here has
// already been classified as either a benign wait (units in flight — no longer an error at
// all) or a deadlock naming the stuck units. Re-adding a `!complete` branch would be
// unreachable code that reads like a live second opinion.

/**
 * Pure: throws unless the run may finish. Order is behaviour — manual_required is reported
 * first, because a run waiting on a human is a different instruction from a run whose
 * accounting gates failed, and it is the more specific diagnosis.
 */
export function assertV3RunMayComplete(completion) {
  if (completion.aggregate.counts.manual_required > 0) {
    throw new Error('coverage-contract v3 has unresolved manual_required units; record the manual gate result before completion')
  }
  if (!completion.gates.ok) {
    throw new Error(`coverage-contract v3 run-accounting gates failed: ${completion.gates.failures.join('; ')}`)
  }
}

/**
 * Pure: the message for one applied waiver. Attribution is the point — a waived gate
 * must name the gate, the reason and the human who approved it, or the waiver is not
 * auditable.
 */
export function formatAppliedWaiver(waiver) {
  return `[execution] GATE WAIVED: ${waiver.gate} — ${waiver.reason} (approved by ${waiver.approved_by})`
}
