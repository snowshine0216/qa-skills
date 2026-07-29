// skills/qa-browser-test/scripts/lib/coverage-contract/v3AttemptCounter.mjs
// How many times this run has already dispatched a given v3 unit, split out of
// coverage-contract/v3ExecutionDispatch.mjs under the qa-browser-test size ratchet.
// Pure.
//
// It became a module because the SAME closure was written out twice, verbatim, in
// runV3Execution and v3DispatchEntries — once to enforce the retry cap and once to
// stamp the generation onto the prompt. Two copies of a counter that must agree is
// exactly the shape that drifts: a cap counting one thing while the generation counts
// another mis-books the retry budget silently.

/**
 * Pure: a counter over `events` for one run. Returns a function so the event list is
 * walked once per call site rather than once per unit.
 *
 * `scenario_start` scoped to the execution stage is the definition of an attempt here —
 * the same shape the per-stage spawn counters use, but keyed per UNIT rather than per
 * stage.
 */
export function scenarioAttemptCounter(events) {
  return (scenarioId) => events.filter(
    (event) => event.kind === 'scenario_start' && event.stage === 'execution' && event.scenario_id === scenarioId,
  ).length
}
