import { it, expect } from 'vitest'
import { validateExecutableSteps } from '../../lib/reviewContracts/executableStepsContract.mjs'
import { validatePlanSpineCoverage } from '../../lib/spineEvidence/planSpineCoverage.mjs'
import { technicalOccupancyFixture } from '../spineEvidence/fixtures/projectionFixture.mjs'

it('masks classified raw wording only after complete proof bound to the identical original plan', () => {
  const x = technicalOccupancyFixture(); const strictSpineProof = validatePlanSpineCoverage(x)
  expect(validateExecutableSteps(x.planText).ok).toBe(false)
  expect(validateExecutableSteps(x.planText, { strictSpineProof }).ok).toBe(true)
  expect(validateExecutableSteps(x.planText + '\n', { strictSpineProof }).ok).toBe(false)
})
it.each([
  ['wrong decision', x => { x.decisions.trigger.status = 'vacated' }],
  ['missing block', x => { x.planText = x.planText.split('## Source Traceability Audit')[0] }],
  ['missing UI', x => { x.planText = x.planText.replace('Select Replace Report Filter with a copy of this filter.', 'Open the report.') }],
  ['unrelated technical wording', x => { x.planText = x.planText.replace('\n## Source Traceability Audit', '            - Call service.copyFilter now.\n                - A result appears.\n\n## Source Traceability Audit') }],
])('keeps raw wording rejection when complete current proof fails: %s', (_, change) => {
  const x = technicalOccupancyFixture(); change(x)
  const strictSpineProof = validatePlanSpineCoverage(x)
  expect(strictSpineProof.status).toBe('fail')
  expect(validateExecutableSteps(x.planText, { strictSpineProof }).ok).toBe(false)
})

it('masks multiple separately classified supporting pairs inside the same mapped scenario', () => {
  const x = technicalOccupancyFixture(); const second = structuredClone(x.check)
  second.check_id = 'check-copy-second'
  second.supporting_step.action = 'Capture the second source-reviewed request boundary.'
  second.supporting_step.expected = 'Additional request body: appear Save As body.filterOption shortcut or copy'
  second.supporting_step.claim_key = 'claim-second'; second.supporting_step.trigger_decision_id = 'trigger-second'; second.supporting_step.oracle_decision_id = 'oracle-second'
  x.decisions['trigger-second'] = { ...structuredClone(x.decisions.trigger), question_id: 'trigger-second', claim_key: 'claim-second', other_payload: second.supporting_step.action }
  x.decisions['oracle-second'] = { ...structuredClone(x.decisions.oracle), question_id: 'oracle-second', claim_key: 'claim-second' }
  x.row.planned_technical_checks.push(second)
  x.planText = x.planText.replace('\n## Source Traceability Audit', `            - ${second.supporting_step.action}\n                - ${second.supporting_step.expected}\n\n## Source Traceability Audit`)
  x.planText = x.planText.replace(/```json\n[\s\S]*?\n```/, '```json\n' + JSON.stringify({ schema: 'qpo-planned-technical-checks/v1', checks: x.row.planned_technical_checks }) + '\n```')
  const strictSpineProof = validatePlanSpineCoverage(x)
  expect(strictSpineProof.status).toBe('pass')
  expect(validateExecutableSteps(x.planText, { strictSpineProof }).ok).toBe(true)
})
