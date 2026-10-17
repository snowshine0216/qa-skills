import { it, expect } from 'vitest'
import { applySpineObligationResult } from '../../lib/spineEvidence/applySpineObligationResult.mjs'
import { validatePlanSpineCoverage } from '../../lib/spineEvidence/planSpineCoverage.mjs'
import { projectionFixture } from './fixtures/projectionFixture.mjs'

it('structural candidate success is not approval of an untrusted legacy exclusion', () => {
  const x = projectionFixture(); delete x.bindings.execution_projection
  Object.assign(x.bindings.bindings[0], { disposition: 'excluded', decision_authority: 'invented', reason: 'Claimed exclusion.' })
  const structural = applySpineObligationResult({ base: { ok: true, diagnostics: { errors: [] } }, spine: x.spine, obligationLedger: x.obligationLedger, obligationBindings: x.bindings, strict: true })
  expect(structural.ok).toBe(true)
  expect(validatePlanSpineCoverage(x).status).toBe('fail')
})
