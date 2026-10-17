import { it, expect } from 'vitest'
import { parsePlannedTechnicalChecks } from '../../lib/spineEvidence/spineSupportingPlan.mjs'
import { validatePlanSpineCoverage } from '../../lib/spineEvidence/planSpineCoverage.mjs'
import { plannedFixture } from './fixtures/projectionFixture.mjs'

it('requires the exact planned declaration and complete UI trigger while claiming no runtime execution', () => {
  const x = plannedFixture()
  expect(parsePlannedTechnicalChecks(x.planText)).toMatchObject({ ok: true, present: true, checks: [x.check] })
  const proof = validatePlanSpineCoverage(x)
  expect(proof.status).toBe('pass')
  expect(proof.rows[0]).toMatchObject({ technical_coverage: 'planned_and_present', technical_execution: 'not_executed' })
})
it.each([
  ['missing block', x => { x.planText = x.planText.split('## Source Traceability Audit')[0] }],
  ['wrong section', x => { x.planText = x.planText.replace('Source Traceability Audit', 'Automation suggestions') }],
  ['duplicate block', x => { x.planText += x.planText.slice(x.planText.indexOf('<!-- qpo-planned')) }],
  ['changed literal', x => { x.planText = x.planText.replace('"expected":"POST"', '"expected":"GET"') }],
  ['execution claim', x => { x.planText = x.planText.replace('"status":"planned"', '"status":"executed"') }],
  ['missing UI', x => { x.planText = x.planText.replace('Select Replace Report Filter with a copy of this filter.', 'Open the report.') }],
])('fails incomplete or invented planned coverage: %s', (_, change) => {
  const x = plannedFixture(); change(x)
  expect(validatePlanSpineCoverage(x).status).toBe('fail')
})

it('all coverage/API/live leaves consume the same current technicalPlan and fail without it', async () => {
  const { compileSpineExecutionProjection } = await import('../../lib/spineEvidence/spineExecutionProjection.mjs')
  const { validateSpineCoverage } = await import('../../lib/spine/spineCoverageValidator.mjs')
  const { apiEvidenceClientJourneyFailures } = await import('../../lib/spine/apiEvidenceClientJourney.mjs')
  const { livePlanContract } = await import('../../lib/generator/livePlanContract.mjs')
  const { executionScenariosFromPlan } = await import('../../lib/execution/executionPlanProjection.mjs')
  const x = plannedFixture(); const projection = compileSpineExecutionProjection(x)
  const technicalPlan = parsePlannedTechnicalChecks(x.planText)
  const scenarios = executionScenariosFromPlan(x.planText)
  expect(validateSpineCoverage(x.spine, scenarios, x.mapping, { projection, technicalPlan }).ok).toBe(true)
  expect(apiEvidenceClientJourneyFailures(x.spine, scenarios, { projection, mapping: x.mapping, technicalPlan })).toEqual([])
  expect(validateSpineCoverage(x.spine, scenarios, x.mapping, { projection }).ok).toBe(false)
  const live = livePlanContract(x.planText, {}, { spine: x.spine, spineEvidence: x })
  expect(live.blocking_gaps.filter(gap => /planned technical/.test(gap))).toEqual([])
})
