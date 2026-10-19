// skills/qa-browser-test/scripts/lib/test-plan/testPlanSpawnBudget.mjs
// The test_plan stage's resume check and spawn-attempt budget: how many times this
// run has already dispatched qa-test-planner, and what to do when one of those
// dispatches left no progress artifact behind. Split out of
// test-plan/testPlanStage.mjs's runTestPlan under the qa-browser-test size ratchet,
// mirroring the modules the other three spawning stages already have
// (review/reviewSpawnBudget.mjs, object-provisioning/depClassifierSpawnBudget.mjs,
// run-reporting/finalReportDispatch.mjs).
//
// V1 ONLY. The v2 and v3 arms return before this budget is ever consulted, so a
// sharded planner wave can never be strangled by the monolith's retry cap — the two
// count different things, and progressPlanningStage.mjs does its own per-SHARD
// accounting (`unit_id === shardId`) rather than reusing this.

import { nowIso } from '../../../../../lib/json-io.mjs'
import { finishStageWithEvent } from '../run-context/workflowState.mjs'
import { readProgressTextOrNull } from '../progress-tracking/progressRead.mjs'
import { debugAppend, formatProblemEntry } from '../run-context/debugLog.mjs'
import { MAX_SPAWN_ATTEMPTS } from '../pipeline/stageLimits.mjs'
import { insertLegacyPlanAccess } from './legacyPlanAccess.mjs'

// Pure: how many spawn attempts this run has already charged to the test_plan stage.
// Matches the per-stage counting every other spawning stage does
// (object-provisioning/depClassifierSpawnBudget.mjs, review/reviewSpawnBudget.mjs,
// run-reporting/finalReportDispatch.mjs): `kind === 'spawn'` scoped to the stage name.
export function countTestPlanSpawns(events) {
  return events.filter((e) => e.kind === 'spawn' && e.stage === 'test_plan').length
}

/**
 * I/O: the v1 resume check, as a tri-state answer to "has this stage already been
 * served?". `null` means fall through to a fresh dispatch — which is what a stage
 * that was never in progress produces, and also what an in-progress stage with no
 * output and budget left produces, after recording the problem.
 *
 * The stage status is tested FIRST and the artifact second: a PENDING stage whose
 * test_progress.md happens to exist re-dispatches rather than completing, which is
 * why this is not simply an existence check.
 */
export async function resolveTestPlanResume(state, opts, spawnCount) {
  const { task, run } = state
  if (task.stages.test_plan.status !== 'in_progress') return null

  const progressText = await readProgressTextOrNull(opts.runDir)
  if (progressText !== null) {
    await insertLegacyPlanAccess(opts.runDir, progressText)
    const { task: completedTask, run: completedRun } = await finishStageWithEvent(task, run, 'test_plan', { runDir: opts.runDir })
    return { ...state, task: completedTask, run: completedRun }
  }

  // Output files missing after prior spawn — check retry limit
  if (spawnCount >= MAX_SPAWN_ATTEMPTS) {
    const msg = `test_plan stage failed after ${spawnCount} spawn attempts. Missing: test_progress.md`
    await debugAppend(opts.runDir, formatProblemEntry(nowIso(), msg,
      'Subagent failed to write output file — check absolute path and directory permissions.'))
    throw new Error(msg)
  }
  await debugAppend(opts.runDir, formatProblemEntry(nowIso(),
    `test_plan output missing after spawn attempt ${spawnCount}. Missing: test_progress.md`,
    `Re-emitting spawn manifest (attempt ${spawnCount + 1}/${MAX_SPAWN_ATTEMPTS}).`,
  ))
  return null
}
