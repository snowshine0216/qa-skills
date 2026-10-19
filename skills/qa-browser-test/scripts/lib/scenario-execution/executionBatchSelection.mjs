// skills/qa-browser-test/scripts/lib/scenario-execution/executionBatchSelection.mjs
// Extracted from pipeline/executionStage.mjs's runExecution (the 2026-07-28
// runExecution decomposition follow-up). Owns Stage 6's scenario selection:
// which units this dispatch round runs, how wide the fan-out is, and the
// scope-fallback rules that keep an `--only`-style filter from wedging a resume.
import { readRequiredLibraryReservations } from '../browser-session/requiredLibraryAuthReservations.mjs'
import { hasRequiredLibraryPolicy } from '../environment/libraryExecutionPolicy.mjs'
import { selectRequiredLibraryUnits } from '../browser-session/requiredLibraryScheduling.mjs'
import { resolveLaneCount } from '../environment/envParser.mjs'
import { selectEligibleUnits } from '../coverage-contract/eligibility.mjs'
import { buildEligibilityInputs } from '../coverage-contract/eligibilityInputs.mjs'
import { updateScenarioStatus } from '../run-context/workflowState.mjs'
import { buildExecutionPlan, filterByIds } from './scenarioRunner.mjs'
import { readKnownAbsences } from '../run-context/knownAbsenceStore.mjs'
import { partitionExpectedAbsentSkips } from './expectedAbsent.mjs'
import {
  applyProvenAbsenceSelection as applyAbsenceDisposition,
  clearStaleSchedulingBlocks as clearAbsenceSchedulingBlocks,
} from './provenAbsenceDisposition.mjs'
import { filterUnitsByScopedAdmission } from '../execution-control/scopedAdmission.mjs'

function markProducerExpectedAbsent(task, skipped) {
  return skipped.reduce(
    (next, { unit, reason }) => updateScenarioStatus(next, unit.id, 'skipped', {
      skipped_reason: reason,
      reason,
    }),
    task,
  )
}

export function applyProvenAbsenceSelection(input) {
  return applyAbsenceDisposition(input)
}

export function clearStaleSchedulingBlocks(task, selected, coverageManifest) {
  return clearAbsenceSchedulingBlocks(task, selected, coverageManifest)
}

/**
 * Pure: the candidate list this round selects from. An explicit scenario filter
 * is a durable execution boundary. It never expands to unrelated scenarios.
 */
export function resolveTestableScope({ allTestable, requestedTestable, statusById, scenarioFilter }) {
  if (!scenarioFilter) return { testable: allTestable, scoped: false }
  return { testable: requestedTestable, scoped: true }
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

  const { remaining, skipped } = partitionExpectedAbsentSkips(scope.testable)
  const taskAfterExpectedAbsent = markProducerExpectedAbsent(task, skipped)
  const selectResult = selectEligibleUnits({
    candidates: remaining, evaluate, limit: Math.max(1, remaining.length),
  })
  const controlled = await filterUnitsByScopedAdmission(runDir, selectResult.selected)
  const blocked = new Map(selectResult.blocked)
  for (const unit of controlled.held) {
    blocked.set(unit.id, { code: 'PREREQUISITE_HELD', detail: { unit_id: unit.id } })
  }
  const registry = await readKnownAbsences(runDir)
  const active = hasRequiredLibraryPolicy(env)
    ? (await readRequiredLibraryReservations(runDir)).map((row) => ({ id: row.unit_id })) : []
  const absenceSelection = await applyProvenAbsenceSelection({
    runDir, task: taskAfterExpectedAbsent, eligible: hasRequiredLibraryPolicy(env)
      ? selectRequiredLibraryUnits(controlled.admitted, { active, manifest: coverageManifest }) : controlled.admitted, registry,
    laneCount: laneCount > 1 ? laneCount : 1, generationFor,
  })

  return {
    ...absenceSelection,
    blocked,
    testable: scope.testable,
    laneCount,
    generationFor,
  }
}
