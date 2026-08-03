import { describe, expect, it } from 'vitest'
import { validateReferencePlan } from '../lib/referencePlanValidator.mjs'

describe('validateReferencePlan', () => {
  it('accepts the orchestrator template shape', () => {
    const plan = `Feature QA Plan (BCIN-1)\n\n## Pre-Requisites\n\n> No additional fixtures required.\n\n- Functional\n    * <P1> Save the report\n        - Click Save\n            - The report is saved\n`
    expect(validateReferencePlan(plan)).toEqual({ valid: true, errors: [], scenarioCount: 1 })
  })

  it('rejects a summary disguised as a plan', () => {
    expect(validateReferencePlan('# Notes\nThe feature saves reports.')).toMatchObject({
      valid: false,
      errors: expect.arrayContaining(['missing_feature_plan_title', 'missing_pre_requisites', 'missing_executable_scenarios']),
    })
  })
})
