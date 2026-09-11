// skills/qa-browser-test/scripts/lib/test-plan/testPlanStage.mjs
// Slice 5 of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/) relocated the test_plan
// stage driver here verbatim from runStage.mjs. runTestPlan has since been
// decomposed on its own terms under the qa-browser-test size ratchet, across four
// collaborators — one per contract version, plus the v1 resume budget:
// testPlanV3Projection, testPlanV2Dispatch, testPlanSpawnBudget, testPlanV1Dispatch
// (and testPlanRewriteRequests, which the v2 arm owns). What is left here is the
// order in which those arms are tried, characterized by
// test/test-plan/testPlanStageOrdering.test.mjs.

import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { beginStageWithEvent, finishStageWithEvent } from '../run-context/workflowState.mjs'
import { generateCoverageExecutionManifest } from '../coverage-contract/manifestGeneration.mjs'
import { resolveRolloutMode } from '../coverage-contract/executionContractV3.mjs'
import { deterministicProjectionMode } from '../trace/stageExecutionMode.mjs'
import { projectV3ManifestIntoState } from './testPlanV3Projection.mjs'
import { dispatchV2PlannerWave } from './testPlanV2Dispatch.mjs'
import { countTestPlanSpawns, resolveTestPlanResume } from './testPlanSpawnBudget.mjs'
import { dispatchV1Planner } from './testPlanV1Dispatch.mjs'
import { tryReuseTestPlan } from './planReuseStage.mjs'

const isV3Candidate = (runDir) => resolveRolloutMode() === 'enforce'
  && existsSync(join(runDir, 'context', 'qa_execution_contract.json'))

async function runV3TestPlan(state, opts) {
  const stageDetails = deterministicProjectionMode(null)
  const started = await beginStageWithEvent(state.task, state.run, 'test_plan', { runDir: opts.runDir, stageDetails })
  const startedState = { ...state, task: started.task, run: started.run }
  try {
    const manifest = await generateCoverageExecutionManifest(opts.runDir)
    return await projectV3ManifestIntoState(startedState, manifest, opts)
  } catch (error) {
    await finishStageWithEvent(started.task, started.run, 'test_plan', { runDir: opts.runDir, stageDetails })
    throw error
  }
}

async function runLegacyTestPlan(state, opts) {
  const { task } = state
  // v2 detection reuses the SAME signal the coverage-contract gate/carry-forward
  // machinery already keys off (generateCoverageExecutionManifest's own return value —
  // null for a v1 run, the frozen manifest for a v2 run, either freshly generated here
  // or read back verbatim from an existing coverage_execution_manifest.json on a
  // resume/rewrite pass). No separate v2-detection code path is introduced.
  //
  // This runs BEFORE the completed short-circuit, not after: an already-completed
  // stage still freezes the manifest downstream stages read.
  const coverageManifest = await generateCoverageExecutionManifest(opts.runDir)
  if (task.stages.test_plan.status === 'completed') return state

  // V1 (coverageManifest === null) falls through untouched to the pre-existing
  // monolithic builder path below.
  if (coverageManifest) return dispatchV2PlannerWave(state, opts)

  // Read spawn events once — used for the retry guard and attempt numbering below.
  // Deliberately after both contract-version arms: this budget is v1's alone.
  const spawnCount = countTestPlanSpawns(await readEvents(opts.runDir))
  const resumed = await resolveTestPlanResume(state, opts, spawnCount)
  return resumed ?? dispatchV1Planner(state, opts, spawnCount)
}

export async function runTestPlan(state, opts) {
  const reused = await tryReuseTestPlan(state, opts)
  if (reused) return reused
  return isV3Candidate(opts.runDir)
    ? runV3TestPlan(state, opts)
    : runLegacyTestPlan(state, opts)
}
