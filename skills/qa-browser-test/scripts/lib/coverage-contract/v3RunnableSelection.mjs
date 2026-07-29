// skills/qa-browser-test/scripts/lib/coverage-contract/v3RunnableSelection.mjs
// Which v3 units this dispatch may run, and which have spent their retry budget. Split
// out of coverage-contract/v3ExecutionDispatch.mjs's runV3Execution under the
// qa-browser-test size ratchet. Pure apart from the runtime it is handed.

import { MAX_SPAWN_ATTEMPTS } from '../pipeline/stageLimits.mjs'
import { scenarioAttemptCounter } from './v3AttemptCounter.mjs'
import { runnableV3Scenarios, stateCompatibleV3Scenarios } from './v3ExecutionRuntime.mjs'

/**
 * Pure: `{ runnable, exhausted }` for this dispatch.
 *
 * `scenarioFilter` is an INCLUDE list applied BEFORE the retry split, so a filtered-out
 * unit is neither dispatched nor counted as exhausted — it simply is not this run's
 * business, and a run narrowed to one unit must not fail on another's spent budget.
 *
 * The cap is `>=`: at MAX_SPAWN_ATTEMPTS prior attempts the unit is exhausted, not owed
 * one more. `stateCompatibleV3Scenarios` is applied only to the survivors, because
 * state compatibility is a question about what may run NOW, not about budget.
 */
export function selectV3Runnable(scenarios, runtime, opts, events) {
  const attemptCount = scenarioAttemptCounter(events)
  const filtered = runnableV3Scenarios(scenarios, runtime)
    .filter((scenario) => !opts.scenarioFilter || opts.scenarioFilter.includes(scenario.id))
  return {
    exhausted: filtered.filter((scenario) => attemptCount(scenario.id) >= MAX_SPAWN_ATTEMPTS),
    runnable: stateCompatibleV3Scenarios(
      filtered.filter((scenario) => attemptCount(scenario.id) < MAX_SPAWN_ATTEMPTS),
      runtime,
    ),
  }
}

/** Pure: the diagnosis for a unit that never produced a terminal result. Names the unit
 * because the operator's next step is to inspect that unit's artifacts. */
export function exhaustedUnitMessage(exhausted) {
  return `coverage-contract v3 unit "${exhausted[0].id}" produced no terminal result after ` +
    `${MAX_SPAWN_ATTEMPTS} spawn attempts; retry cap reached`
}
