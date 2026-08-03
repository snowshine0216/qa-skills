// skills/qa-browser-test/scripts/lib/test-plan/testPlanV3Projection.mjs
// Coverage-contract v3's arm of the test_plan stage, split out of
// test-plan/testPlanStage.mjs's runTestPlan under the qa-browser-test size ratchet.
// The projection itself is pure and lives in coverage-contract/v3DispatchProjection.mjs;
// what is here is the stage bookkeeping that wraps it.

import { finishStageWithEvent } from '../run-context/workflowState.mjs'
import { projectV3Scenarios } from '../coverage-contract/v3DispatchProjection.mjs'
import { deterministicProjectionMode } from '../trace/stageExecutionMode.mjs'

// I/O: in enforce mode the validated machine-owned v3 manifest is already the
// complete execution plan. Project it directly into task state and complete the
// stage; Stage 3 does not invoke the legacy planner or create a v1/v2 progress
// store, so there is no spawn and no manifest to hand off.
export async function projectV3ManifestIntoState(state, coverageManifest, opts) {
  const { task, run } = state
  const stageDetails = deterministicProjectionMode(coverageManifest)
  const projectedTask = { ...task, scenarios: projectV3Scenarios(coverageManifest) }
  const { task: completedTask, run: completedRun } = await finishStageWithEvent(
    projectedTask,
    run,
    'test_plan',
    { runDir: opts.runDir, stageDetails },
  )
  return { ...state, task: completedTask, run: completedRun }
}
