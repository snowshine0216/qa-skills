import { resolve } from 'node:path'
import { withNamedRunLock } from '../unit-commit/commitLock.mjs'
import { prepareEditedPlanLocked } from './prepare.mjs'
import { commitEditedPlanLocked } from './commit.mjs'
import { assertInputs } from './inputs.mjs'
import { ledgerPath } from './store.mjs'
import { manifestPathFor } from './paths.mjs'
import { assertEditedPlanOutputs } from './outputConfinement.mjs'

function withEditedPlanLock(input, execute) {
  const runDir = resolve(input.runDir)
  assertInputs(runDir, input.shard)
  return withNamedRunLock(runDir, '.edited-plan.lock', () => {
    assertEditedPlanOutputs(runDir, [ledgerPath(runDir), manifestPathFor(runDir, input.shard)])
    return execute({ ...input, runDir })
  })
}
export async function prepareEditedPlan(input) {
  return withEditedPlanLock(input, prepareEditedPlanLocked)
}
export async function commitEditedPlan(input) {
  return withEditedPlanLock(input, commitEditedPlanLocked)
}
