import { it, expect } from 'vitest'
import { validateSpineCoverage } from '../../lib/spine/spineCoverageValidator.mjs'
import { apiEvidenceClientJourneyFailures } from '../../lib/spine/apiEvidenceClientJourney.mjs'
import { implementationTokenSpineValueFailures } from '../../lib/spine/spineValueProductLanguage.mjs'
import { compileSpineExecutionProjection } from '../../lib/spineEvidence/spineExecutionProjection.mjs'
import { executionScenariosFromPlan } from '../../lib/execution/executionPlanProjection.mjs'
import { projectionFixture } from './fixtures/projectionFixture.mjs'

it('uses one checked projection for coverage, API journeys and product language', () => {
  const x = projectionFixture(); const projection = compileSpineExecutionProjection(x)
  const scenarios = executionScenariosFromPlan(x.planText)
  expect(validateSpineCoverage(x.spine, scenarios, x.mapping, { projection }).ok).toBe(true)
  expect(apiEvidenceClientJourneyFailures(x.spine, scenarios, { projection, mapping: x.mapping })).toEqual([])
  expect(implementationTokenSpineValueFailures(x.spine, { projection })).toEqual([])
  const wrong = scenarios.map(row => ({ ...row, steps: [] }))
  expect(apiEvidenceClientJourneyFailures(x.spine, wrong, { projection, mapping: x.mapping }).length).toBeGreaterThan(0)
})
it('invalid checked context never enables legacy proof or lint suppression', () => {
  const x = projectionFixture(); const projection = { ok: false, mode: 'projected', failures: ['invalid projection'] }
  expect(validateSpineCoverage(x.spine, [], x.mapping, { projection }).ok).toBe(false)
  expect(apiEvidenceClientJourneyFailures(x.spine, [], { projection, mapping: x.mapping })).toContain('invalid projection')
  expect(implementationTokenSpineValueFailures(x.spine, { projection })).toContain('invalid projection')
})

it('never treats projected title arrays as legacy interaction coverage', () => {
  expect(validateSpineCoverage({ dimensions: [], interactions: [{ id: 'legacy-interaction' }] }, [], { 'legacy-interaction': ['Any title'] }).ok).toBe(false)
})
