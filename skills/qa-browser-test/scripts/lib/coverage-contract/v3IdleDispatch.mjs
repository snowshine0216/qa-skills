// skills/qa-browser-test/scripts/lib/coverage-contract/v3IdleDispatch.mjs
// #472 — telling a normal poll tick apart from a genuine scheduling deadlock.
//
// runV3Execution reaches "nothing runnable" two ways that look identical from inside the
// stage but mean opposite things to an operator:
//
//   awaiting-inflight  units are RUNNING in their subagents. Correct behaviour: return and
//                      let the orchestrator re-enter. Not an error, and must not be logged
//                      as one.
//   deadlock           work is outstanding and nothing is in flight to unblock it. The
//                      dependency graph really is stuck and needs a human.
//
// Before this both threw the same Error and both surfaced in trace.jsonl as a stage `fail`.
// BCIN-8194 has a real `lifecycle: "fail"` at 01:21:38Z for what was simply two P0/P1 units
// mid-flight; distinguishing them took manually cross-referencing scenario timestamps.
//
// Pure: no I/O, no mutation.

// The statuses that represent work the run still owes. Deliberately the completion-blocker
// set from statusAggregate.mjs MINUS `manual_required`, which assertV3RunMayComplete
// diagnoses first and more specifically (a run waiting on a human is a different instruction
// from a run whose graph is stuck). `conditional` is absent on purpose: a canary that never
// unlocked is an expected terminal state, not a stranded unit (#470).
const OUTSTANDING = new Set(['pending', 'running'])

const unitIdsWithStatus = (view, statuses, wanted) => (view?.units ?? [])
  .filter((u) => statuses.get(u.unit_id) === wanted)
  .map((u) => u.unit_id)

/**
 * Pure: why this dispatch has nothing to run.
 * -> { kind: 'awaiting-inflight' | 'deadlock' | 'complete', units }
 *
 * `awaiting-inflight` wins whenever anything is running, even alongside parked units: a
 * pending unit behind a running one is not stuck, it is queued — the running unit may be
 * exactly what unlocks it.
 */
export function classifyIdleDispatch(view, statuses) {
  const running = unitIdsWithStatus(view, statuses, 'running')
  if (running.length > 0) return { kind: 'awaiting-inflight', units: running }

  const outstanding = (view?.units ?? [])
    .filter((u) => OUTSTANDING.has(statuses.get(u.unit_id)))
    .map((u) => u.unit_id)
  return outstanding.length > 0
    ? { kind: 'deadlock', units: outstanding }
    : { kind: 'complete', units: [] }
}

/** Pure: the operator-facing diagnosis. Names the stuck units — the whole point is that the
 * reader should not have to cross-reference scenario timestamps to find them. */
export function deadlockMessage(units) {
  return 'coverage-contract v3 has non-terminal units but none are runnable and none are ' +
    `in flight; inspect dependency and journal state for: ${units.join(', ')}`
}

/** Pure: the log line for a benign wait. Explicitly not an error. */
export function awaitingInflightMessage(units) {
  return `[execution] waiting on ${units.length} in-flight unit(s): ${units.join(', ')}`
}

export { waitReasonFromIdleKind } from './schedulerWaitReason.mjs'
