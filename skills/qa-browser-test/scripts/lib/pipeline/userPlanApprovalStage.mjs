// skills/qa-browser-test/scripts/lib/pipeline/userPlanApprovalStage.mjs
// Slice 8 (Task 13) of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: the user_plan_approval stage driver,
// runUserPlanApprovalStage.
//
// Design rationale, relocated from the comment that used to sit directly
// above this function's old declaration in runStage.mjs (Task 16,
// Increment 3 — "Bind whole-plan user approval to an immutable snapshot"),
// and corrected here rather than reproduced as-is — see D8 in
// discovered-defects.md for what was wrong with the original wording.
// This function delegates rather than reimplements, mirroring runTestPlan's
// delegation (via test-plan/testPlanV2Dispatch.mjs) to runProgressPlanningStage
// and runReview's (via review/reviewDispatch.mjs) to runShardedReviewStage.
// The delegation is split, not singular: non-v3 plans hand the whole
// dispatch/resume/digest-binding/feedback-routing state machine to
// pipeline/progressApprovalStage.mjs, while v3 coverage-contract
// manifests (coverage_contract_version === 3) route instead to
// ./v3ApprovalStage.mjs. Wired into STAGE_HANDLERS
// (pipeline/stageDispatch.mjs) as
// `user_plan_approval: runUserPlanApprovalStage` — this function itself,
// not `runProgressApprovalStage` directly.

import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { saveState } from '../run-context/workflowState.mjs'
import { runProgressApprovalStage } from './progressApprovalStage.mjs'
import { runTestObjectDecisionsGate } from './testObjectDecisionsGate.mjs'
import { assertV3RolloutMode } from '../coverage-contract/v3RolloutGuard.mjs'

export async function runUserPlanApprovalStage(state, opts) {
  const gated = await runTestObjectDecisionsGate({ state, runDir: opts.runDir, saveState })
  const manifest = await readJson(join(opts.runDir, 'coverage_execution_manifest.json'), null)
  if (manifest?.coverage_contract_version === 3) {
    assertV3RolloutMode()
    const { runV3ApprovalStage } = await import('./v3ApprovalStage.mjs')
    return runV3ApprovalStage(gated, opts)
  }
  return runProgressApprovalStage(gated, opts)
}
