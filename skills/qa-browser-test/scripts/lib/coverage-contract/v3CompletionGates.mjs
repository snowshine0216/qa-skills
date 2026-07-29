// skills/qa-browser-test/scripts/lib/coverage-contract/v3CompletionGates.mjs
// What a v3 run must satisfy before the execution stage may finish, split out of
// coverage-contract/v3ExecutionDispatch.mjs's runV3Execution under the qa-browser-test
// size ratchet.
//
// Each throw is an operator-facing DIAGNOSIS of a stuck run, not a generic failure —
// which of the three fires tells the operator what to go and do. They were asserted
// nowhere before test/coverage-contract/v3ExecutionDispatchOrdering.test.mjs; only the
// gates one had coverage, via pipeline/gateWaiverStage.test.mjs.

/**
 * Pure: throws unless the run may finish. Order is behaviour — manual_required is
 * reported before "nothing runnable", because a run waiting on a human is a different
 * instruction from a run whose dependency graph is stuck, and the first is the more
 * specific diagnosis.
 */
export function assertV3RunMayComplete(completion) {
  if (completion.aggregate.counts.manual_required > 0) {
    throw new Error('coverage-contract v3 has unresolved manual_required units; record the manual gate result before completion')
  }
  if (!completion.aggregate.complete) {
    throw new Error('coverage-contract v3 has non-terminal units but none are runnable; inspect dependency and journal state')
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
