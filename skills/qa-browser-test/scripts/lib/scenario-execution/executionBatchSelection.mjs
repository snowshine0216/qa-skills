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
import { nowIso } from '../../../../../lib/json-io.mjs'
import { readKnownAbsences } from '../run-context/knownAbsenceStore.mjs'
import { classifyProvenAbsence } from './provenAbsence.mjs'
import { commitSyntheticScenario } from '../unit-commit/syntheticScenarioCommit.mjs'
import { attemptScratchDir } from '../unit-commit/unitContainer.mjs'
import { persistExecutionScenarioSidecars } from './executionRequests.mjs'

function absenceReason(citation) {
  return {
    code: 'PROVEN_ABSENCE',
    detail: `Skipped browser dispatch because ${citation.proving_unit} already proved this control absent.`,
    proving_unit: citation.proving_unit,
    evidence: citation.evidence,
  }
}

function syntheticAbsenceResult(scenario, classification, recordedAt) {
  const statusReason = absenceReason(classification.citation)
  return {
    scenario_id: scenario.id,
    status: 'fail',
    failure_kind: 'product_assertion',
    status_reason: statusReason,
    started_at: recordedAt,
    completed_at: recordedAt,
    steps_total: classification.droppedChecks.length,
    steps_pass: 0,
    observations: [statusReason.detail],
    errors: [{
      code: 'UI_CONTROL_ABSENT',
      detail: statusReason.detail,
      proving_unit: classification.citation.proving_unit,
      evidence: classification.citation.evidence,
      dropped_checks: classification.droppedChecks,
    }],
  }
}

function syntheticAbsenceMeta(scenario, recordedAt) {
  return {
    scenario_id: scenario.id,
    agent_name: 'orchestrator',
    agent_runtime: 'synthetic',
    fallback_used: false,
    attempt: 0,
    synthetic: true,
    started_at: recordedAt,
    completed_at: recordedAt,
    findings_before: 0,
    findings_after: 0,
    findings_captured: 0,
    findings_synced_files: [],
    screenshots_count: 0,
    result_path: `scenarios/${scenario.id}/result.json`,
    usage_path: null,
    written_at: recordedAt,
  }
}

async function writeSyntheticAbsence(runDir, scenario, classification, recordedAt, generation) {
  await commitSyntheticScenario({
    runDir, scenario, generation, recordedAt,
    result: syntheticAbsenceResult(scenario, classification, recordedAt),
    meta: syntheticAbsenceMeta(scenario, recordedAt),
  })
}

export async function applyProvenAbsenceSelection({
  runDir, task, eligible, registry, laneCount, generationFor = () => 1, now = nowIso(),
}) {
  const selected = []
  const synthetic = []
  let projectedTask = task

  for (const scenario of eligible) {
    const classification = classifyProvenAbsence(scenario, registry)
    if (classification.kind === 'skip') {
      await writeSyntheticAbsence(runDir, scenario, classification, now, generationFor(scenario.id))
      const statusReason = absenceReason(classification.citation)
      projectedTask = updateScenarioStatus(projectedTask, scenario.id, 'fail', { status_reason: statusReason })
      synthetic.push(scenario)
      continue
    }
    if (selected.length >= laneCount) continue
    selected.push(classification.kind === 'mixed'
      ? {
          ...classification.scenario,
          proven_absence_projection: {
            schema_version: 1,
            dropped_checks: classification.droppedChecks,
            citation: classification.citation,
          },
        }
      : scenario)
  }
  await persistExecutionScenarioSidecars(selected.map((scenario) => ({
    scenario,
    scratchDir: attemptScratchDir(runDir, 'scenario', scenario.id, generationFor(scenario.id)),
  })))
  return { selected, synthetic, task: projectedTask }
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

  const testable = scope.testable
  const selectResult = selectEligibleUnits({
    candidates: testable, evaluate, limit: Math.max(1, testable.length),
  })
  const registry = await readKnownAbsences(runDir)
  const absenceSelection = await applyProvenAbsenceSelection({
    runDir, task, eligible: selectResult.selected, registry,
    laneCount: laneCount > 1 ? laneCount : 1, generationFor,
  })

  return {
    ...absenceSelection,
    blocked: selectResult.blocked,
    testable,
    laneCount,
    generationFor,
  }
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
