// skills/qa-browser-test/scripts/lib/review/reviewDispatch.mjs
// Slice 3 of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: dispatchShardedReview (Task 14's coverage-contract v2
// review dispatch, translating shardedReviewStage.mjs's decision into the
// same task/run bookkeeping every other stage handler owns — called only from
// review/reviewStage.mjs's runReview once a v2 manifest AND a genuinely
// canonical/sharded progress store are both present). Originally paired with
// materializeReviewResultSnapshot in this file; that helper moved out to its
// own reviewArtifacts.mjs (post-review fix) because it shares no caller or
// purpose with dispatchShardedReview — its only caller is the final_report stage's
// finalReportSnapshots.mjs, not the review stage. (Slice 3 said "the knowledge-save
// stage"; wrong when written — see reviewArtifacts.mjs's own header.)
import { join } from 'node:path'
import { writeJson, nowIso } from '../../../../../lib/json-io.mjs'
import { debugAppend, formatProblemEntry } from '../run-context/debugLog.mjs'
import { resetStage, saveState, finishStageWithEvent } from '../run-context/workflowState.mjs'
import { runShardedReviewStage } from './shardedReviewStage.mjs'

// Coverage-contract v2 review dispatch (Task 14, Increment 3 — "Add structured
// per-shard qualitative review"): translates runShardedReviewStage's decision
// into the SAME task/run bookkeeping shape every other stage handler owns —
// shardedReviewStage.mjs itself never touches task.stages or resetStage, mirroring
// the split established between runProgressPlanningStage (the state machine) and
// the test_plan stage driver (the caller that owns stage completion).
//   - 'passed'          -> finishStageWithEvent (review stage completes).
//   - 'rewrite_required' -> reset test_plan + review to pending (mirrors the v1
//                           FAIL branch below). No separate persistence needed —
//                           runShardedReviewStage already appended a
//                           `review_rewrite_requested` event for every entry in
//                           result.rewriteRequests before returning; the NEXT
//                           test_plan wave reconstructs them straight from that
//                           event log (testPlanRewriteRequests.mjs's loadPendingRewriteRequests).
//   - 'blocked'         -> a non-waivable stop. Never resets planner shards, never
//                           retried with identical header content. Task 15 owns any
//                           richer gate-routing/operator-choice flow for this
//                           outcome — Task 14 records the decision
//                           (review_block.json) and throws.
export async function dispatchShardedReview(state, opts) {
  const { task, run } = state
  const result = await runShardedReviewStage(state, opts)

  if (result.status === 'passed') {
    const { task: completedTask, run: completedRun } = await finishStageWithEvent(task, run, 'review', { runDir: opts.runDir })
    return { ...state, task: completedTask, run: completedRun }
  }

  if (result.status === 'blocked') {
    await writeJson(join(opts.runDir, 'review_block.json'), {
      classification: result.classification, findings: result.findings, timestamp: nowIso(),
    })
    await debugAppend(opts.runDir, formatProblemEntry(nowIso(),
      `header/global qualitative review blocked (classification: ${result.classification})`,
      'Non-waivable — never retried with identical header content. Resolve the underlying source data or builder defect before re-running.'))
    throw new Error(`review_blocked: header review failed — classification "${result.classification}". See review_block.json for findings.`)
  }

  // result.status === 'rewrite_required' — events already persisted by
  // runShardedReviewStage; nothing left to write here.
  let resetTask = resetStage(task, 'test_plan')
  resetTask = resetStage(resetTask, 'review')
  await saveState({ ...state, task: resetTask, run })
  return { ...state, task: resetTask, run }
}
