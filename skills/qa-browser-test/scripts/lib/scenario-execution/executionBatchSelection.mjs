// skills/qa-browser-test/scripts/lib/scenario-execution/executionBatchSelection.mjs
// Extracted from pipeline/executionStage.mjs's runExecution (the 2026-07-28
// runExecution decomposition follow-up). Owns Stage 6's scenario selection:
// which units this dispatch round runs, how wide the fan-out is, and the
// scope-fallback rules that keep an `--only`-style filter from wedging a resume.
import { updateScenarioStatus } from '../run-context/workflowState.mjs'
import { resolveLaneCount } from '../environment/envParser.mjs'
import { selectEligibleUnits } from '../coverage-contract/eligibility.mjs'
import { isSchedulingBlocked } from '../coverage-contract/unitScheduling.mjs'
import { buildEligibilityInputs } from '../coverage-contract/eligibilityInputs.mjs'
import { buildExecutionPlan, filterByIds } from './scenarioRunner.mjs'

/**
 * Pure: the candidate list this round selects from. An explicit scenario filter
 * is honoured only while its scope still holds runnable work — once every
 * requested unit is terminal, the run resumes over the full testable set rather
 * than reporting nothing to do.
 */
export function resolveTestableScope({ allTestable, requestedTestable, statusById, scenarioFilter }) {
  if (!scenarioFilter) return { testable: allTestable, scoped: false }
  const scopeHasPending = requestedTestable.some(
    (scenario) => ['pending', 'error'].includes(statusById.get(scenario.id)),
  )
  return scopeHasPending
    ? { testable: requestedTestable, scoped: true }
    : { testable: allTestable, scoped: false }
}

/**
 * I/O: choose this round's batch.
 *
 * selectEligibleUnits (coverage-contract/eligibility.mjs) never stops scanning early
 * when nothing has been selected yet (its cutoff is `selected.length >= limit`, and that
 * never trips at 0) — so whenever `selected` comes back empty, `blocked` already carries
 * every candidate's reason, not just a prefix. That is exactly the "evaluate ALL remaining
 * pending candidates" Task 5 asks for, with no second pass.
 *
 * The deps/setup eligibility inputs are built by buildEligibilityInputs — the SAME
 * construction the resume-reopen probe at the top of runExecution already used to decide
 * whether to fall through to here at all (review finding #1).
 *
 * QA_BROWSER_LANES (default 5) drives fan-out; QA_BROWSER_PARALLEL=false forces serial.
 */
export async function selectExecutionBatch({ runDir, task, scenarios, coverageManifest, scenarioFilter, env }) {
  const { testable: allTestable } = buildExecutionPlan(scenarios)
  const requestedTestable = scenarioFilter ? filterByIds(allTestable, scenarioFilter) : allTestable
  const laneCount = resolveLaneCount(env)
  const { generationFor, statusById, evaluate } = await buildEligibilityInputs({ task, runDir, coverageManifest })

  const scope = resolveTestableScope({ allTestable, requestedTestable, statusById, scenarioFilter })
  if (scenarioFilter && !scope.scoped) {
    console.log('[execution] requested scenario scope is terminal; resuming with the next pending batch')
  }

  const selectFrom = (candidates) =>
    selectEligibleUnits({ candidates, evaluate, limit: laneCount > 1 ? laneCount : 1 })

  let testable = scope.testable
  let selectResult = selectFrom(testable)
  if (selectResult.selected.length === 0 && scenarioFilter && scope.scoped) {
    console.log('[execution] requested scenario scope has no runnable units; resuming with the next pending batch')
    testable = allTestable
    selectResult = selectFrom(testable)
  }

  return { selected: selectResult.selected, blocked: selectResult.blocked, testable, laneCount, generationFor }
}

/**
 * Pure-ish: clear a PRIOR round's scheduling-blocked status from any unit about to
 * dispatch this round.
 *
 * Fix A2 (Task 5) re-entry: a run whose progress store already rebuilt task.scenarios
 * fresh this resume has nothing left to clear here, so this is a no-op for that case.
 * Otherwise the stale 'blocked' status and its structured status_reason would linger
 * under a unit that is, this very round, actually being dispatched.
 */
export function clearStaleSchedulingBlocks(task, selected, coverageManifest) {
  return selected.reduce((acc, s) => {
    const current = (acc.scenarios || []).find((sc) => sc.id === s.id)
    if (!current || !isSchedulingBlocked(current)) return acc
    return updateScenarioStatus(acc, s.id, 'pending', { status_reason: undefined },
      coverageManifest ? { manifest: coverageManifest } : {})
  }, task)
}
