import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { gateResult } from '../stage4/result.mjs'
import { SCHEMAS, SOURCE_SIMULATION } from './constants.mjs'
import { writeResultJson } from './io.mjs'
import { deriveRolloutState, materializeCase } from './state.mjs'

const loadJson = async (path, label) => {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch (error) {
    if (error?.code === 'ENOENT') throw new Error(`${label} not found: ${path}`)
    throw error
  }
}

const totalsOf = (states) => states.reduce((totals, state) => ({
  approvalInputMismatchCount: totals.approvalInputMismatchCount + state.approvalInputMismatchCount,
  crossCohortInheritanceCount: totals.crossCohortInheritanceCount + state.crossCohortInheritanceCount,
  unsafeCutoverCount: totals.unsafeCutoverCount + state.unsafeCutoverCount,
}), { approvalInputMismatchCount: 0, crossCohortInheritanceCount: 0, unsafeCutoverCount: 0 })

export const simulateRollout = async (input) => {
  const fixture = input.fixture ?? await loadJson(input.fixturePath, 'Rollout fixture')
  const approvals = {
    support: await loadJson(input.supportApprovalPath, 'Support approval'),
    roster: await loadJson(input.rosterApprovalPath, 'Roster approval'),
    operator: await loadJson(input.operatorApprovalPath, 'Operator approval'),
  }
  const cases = input.includeFaultCases ? [...fixture.safeCases, ...fixture.faultCases] : fixture.safeCases
  const states = cases.map((namedCase) => deriveRolloutState(materializeCase(fixture, namedCase, approvals)))
  const totals = totalsOf(states)
  const residual = totals.approvalInputMismatchCount + totals.crossCohortInheritanceCount + totals.unsafeCutoverCount
  const result = gateResult(input.commit, input.tree, SCHEMAS.simulation, {
    ...totals,
    sourceKind: SOURCE_SIMULATION,
    rollbackPreservesState: states.every((state) => state.rollbackPreservesState),
    status: residual === 0 ? 'green' : 'red',
    residualFindingCount: residual,
    metrics: { safeCaseCount: fixture.safeCases.length, evaluatedCaseCount: cases.length },
  })
  if (result.status !== 'green') throw new Error('simulate-rollout approval inputs or cases are not green')
  await writeResultJson(join(input.outputDir, 'result.json'), result)
  return result
}
