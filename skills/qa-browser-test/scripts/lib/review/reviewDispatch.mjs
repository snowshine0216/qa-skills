// skills/qa-browser-test/scripts/lib/review/reviewDispatch.mjs
// Slice 3 of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: materializeReviewResultSnapshot (the best-effort I/O
// helper that snapshots the current review_result.md, v1 or v2/sharded, as an
// immutable content-addressed artifact — runStage.mjs's own knowledge-save
// stage calls this back) and dispatchShardedReview (Task 14's coverage-contract
// v2 review dispatch, translating shardedReviewStage.mjs's decision into the
// same task/run bookkeeping every other stage handler owns — called only from
// review/reviewStage.mjs's runReview once a v2 manifest AND a genuinely
// canonical/sharded progress store are both present).
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { writeJson, nowIso } from '../../../../../lib/json-io.mjs'
import { debugAppend, formatProblemEntry } from '../run-context/debugLog.mjs'
import { resetStage, saveState, finishStageWithEvent } from '../run-context/workflowState.mjs'
import { readProgress } from '../progress-tracking/progressRepository.mjs'
import { materializeDerivedSnapshot } from '../run-artifacts/derivedSnapshot.mjs'
import { runShardedReviewStage, legacyReviewResultFile, reviewResultSummaryFile } from './shardedReviewStage.mjs'

// I/O: materialize the current review_result.md — v1's root legacy artifact, or
// (Task 14) v2's derived reviews/test-plan/review_result.md — as an immutable
// content-addressed snapshot. Neither literal filename is embedded here anymore:
// both paths are resolved through shardedReviewStage.mjs (legacyReviewResultFile /
// reviewResultSummaryFile), the module that now owns both review-result artifact
// names (repositoryBoundary.test.mjs's ALLOWLIST). Mirrors runReview's own
// format check — a v2 manifest with a still-legacy-monolith progress store (the
// transitional shape) uses the ROOT artifact, exactly like runReview's v1 branch
// does for it. Throws when no review_result.md exists yet for the run's format (a
// run that has never completed the review stage) — the call site is best-effort
// (`.catch(() => null)`).
export async function materializeReviewResultSnapshot(runDir) {
  const progress = await readProgress(runDir).catch((err) => {
    if (err.code === 'PROGRESS_MISSING') return null
    throw err
  })
  const path = progress?.format === 'sharded' ? reviewResultSummaryFile(runDir) : legacyReviewResultFile(runDir)
  const bytes = await readFile(path, 'utf8')
  return materializeDerivedSnapshot({ runDir, stem: 'review_result', extension: 'md', bytes })
}

// Coverage-contract v2 review dispatch (Task 14, Increment 3 — "Add structured
// per-shard qualitative review"): translates runShardedReviewStage's decision
// into the SAME task/run bookkeeping shape every other stage handler owns —
// shardedReviewStage.mjs itself never touches task.stages or resetStage, mirroring
// the split established between runProgressPlanningStage (the state machine) and
// runTestPlan (the caller that owns stage completion).
//   - 'passed'          -> finishStageWithEvent (review stage completes).
//   - 'rewrite_required' -> reset test_plan + review to pending (mirrors the v1
//                           FAIL branch below). No separate persistence needed —
//                           runShardedReviewStage already appended a
//                           `review_rewrite_requested` event for every entry in
//                           result.rewriteRequests before returning; the NEXT
//                           test_plan wave reconstructs them straight from that
//                           event log (loadPendingRewriteRequests, above).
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
