// skills/qa-browser-test/scripts/lib/test-plan/testPlanV2Dispatch.mjs
// Coverage-contract v2's arm of the test_plan stage, split out of
// test-plan/testPlanStage.mjs's runTestPlan under the qa-browser-test size ratchet.
//
// Task 13, Increment 3 — "Build bounded shard context and resumable planner waves":
// the ENTIRE dispatch/resume/retry-budget/completion state machine for a per-shard
// planner wave lives in pipeline/progressPlanningStage.mjs. This is a narrow call
// into it, not a second copy of it — which is exactly why it stayed narrow enough
// to be lifted out whole.

import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { runProgressPlanningStage } from '../pipeline/progressPlanningStage.mjs'
import { loadPendingRewriteRequests } from './testPlanRewriteRequests.mjs'

// I/O: re-sync task.scenarios from disk, then delegate the wave. `rewriteRequests`
// (Task 14) is reconstructed straight from the events log — empty for a fresh run
// that has never failed review.
export async function dispatchV2PlannerWave(state, opts) {
  const { task } = state
  // Fix A1 (Task 2): a FRESH freeze (generateCoverageExecutionManifest, which the
  // caller ran before choosing this branch) seeds task.scenarios directly on disk with
  // one pending entry per browser unit — but `task` was captured from `state` BEFORE
  // that write, and runProgressPlanningStage calls saveState at least once before this
  // process exits. Re-sync the in-memory scenarios array from disk so that save can
  // never clobber the freeze-time seed back to the stale pre-freeze array. A resume (no
  // freeze happened this call) reads back the identical array, so this is a no-op in
  // every other case.
  const freshTask = await readJson(join(opts.runDir, 'task.json'), null)
  const syncedState = freshTask ? { ...state, task: { ...task, scenarios: freshTask.scenarios ?? task.scenarios } } : state
  const rewriteRequests = await loadPendingRewriteRequests(opts.runDir)
  return runProgressPlanningStage(syncedState, opts, { rewriteRequests })
}
