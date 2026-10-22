import { resolve } from 'node:path'
import { withNamedRunLock } from '../unit-commit/commitLock.mjs'
import { prepareEditedPlanLocked } from './prepare.mjs'
import { commitEditedPlanLocked } from './commit.mjs'

export async function prepareEditedPlan(input) {
  const runDir = resolve(input.runDir)
  return withNamedRunLock(runDir, '.edited-plan.lock', () => prepareEditedPlanLocked({ ...input, runDir }))
}

export async function commitEditedPlan(input) {
  const runDir = resolve(input.runDir)
  return withNamedRunLock(runDir, '.edited-plan.lock', () => commitEditedPlanLocked({ ...input, runDir }))
}
