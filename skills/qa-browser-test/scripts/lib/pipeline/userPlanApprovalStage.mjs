// skills/qa-browser-test/scripts/lib/pipeline/userPlanApprovalStage.mjs
// Slice 8 (Task 13) of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: the user_plan_approval stage driver,
// runUserPlanApprovalStage.

import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { runProgressApprovalStage } from './progressApprovalStage.mjs'
import { assertV3RolloutMode } from '../coverage-contract/v3RolloutGuard.mjs'

export async function runUserPlanApprovalStage(state, opts) {
  const manifest = await readJson(join(opts.runDir, 'coverage_execution_manifest.json'), null)
  if (manifest?.coverage_contract_version === 3) {
    assertV3RolloutMode()
    const { runV3ApprovalStage } = await import('./v3ApprovalStage.mjs')
    return runV3ApprovalStage(state, opts)
  }
  return runProgressApprovalStage(state, opts)
}
