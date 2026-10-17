import { it, expect } from 'vitest'
import { validateTechnicalOccupancyDeclaration } from '../../lib/spineEvidence/spineTechnicalOccupancy.mjs'
import { compileSpineExecutionProjection } from '../../lib/spineEvidence/spineExecutionProjection.mjs'
import { validatePlanSpineCoverage } from '../../lib/spineEvidence/planSpineCoverage.mjs'
import { technicalOccupancyFixture } from './fixtures/projectionFixture.mjs'

it('preserves an exact current accepted technical pair as support while requiring independent UI proof', () => {
  const x = technicalOccupancyFixture()
  expect(validateTechnicalOccupancyDeclaration({ check: x.check, row: x.row, decisions: x.decisions }).ok).toBe(true)
  expect(compileSpineExecutionProjection(x).ok).toBe(true)
  const proof = validatePlanSpineCoverage(x)
  expect(proof.status).toBe('pass')
  expect(proof.rowProofs.get(x.rowId).witnessAssignments[0].action_step_indexes).toEqual([0])
})
it.each([
  ['stale decision', x => { x.decisions.trigger.status = 'stale' }],
  ['changed action', x => { x.check.supporting_step.action += ' changed' }],
  ['wrong claim', x => { x.check.supporting_step.claim_key = 'another' }],
  ['wrong location', x => { x.check.assertions[0].location = 'host-params' }],
  ['wrong oracle label', x => { x.check.supporting_step.expected = 'Another oracle' }],
])('rejects unbound occupancy declaration: %s', (_, change) => {
  const x = technicalOccupancyFixture(); change(x)
  expect(compileSpineExecutionProjection(x).ok).toBe(false)
})
it.each([
  ['missing block', x => { x.planText = x.planText.split('## Source Traceability Audit')[0] }],
  ['duplicate pair', x => { const s = x.check.supporting_step; x.planText = x.planText.replace('\n## Source Traceability Audit', `            - ${s.action}\n                - ${s.expected}\n\n## Source Traceability Audit`) }],
  ['self trigger', x => { x.row.contract.witnesses[0].action_fragments = [x.check.supporting_step.action] }],
  ['other technical prose', x => { x.planText = x.planText.replace('\n## Source Traceability Audit', '            - Call service.copyFilter now.\n                - The report filter is an editable private copy.\n\n## Source Traceability Audit') }],
])('occupancy cannot waive UI or metadata checks: %s', (_, change) => {
  const x = technicalOccupancyFixture(); change(x)
  expect(validatePlanSpineCoverage(x).status).toBe('fail')
})
