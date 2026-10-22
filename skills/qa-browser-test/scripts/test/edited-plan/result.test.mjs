import { describe, expect, it } from 'vitest'
import { validateEditedPlanResult } from '../../lib/edited-plan/result.mjs'

const row = (step, status) => ({
  step, expected: step, observed: `Observed ${step}`, status,
  evidence: [`evidence for ${step}`], screenshots: [],
})

describe('validateEditedPlanResult', () => {
  it('enforces fail > blocked > pass instead of accepting a passing partial verdict', () => {
    const unit = { id: 'scenario-01', checks: ['first', 'second'] }
    const result = {
      scenario_id: 'scenario-01', execution_mode: 'edited_plan', status: 'pass',
      verification: [row('first', 'pass'), row('second', 'fail')],
    }
    expect(() => validateEditedPlanResult(result, unit)).toThrow(/status must be fail/)
  })

  it('never accepts pass when no authored checks were parsed', () => {
    const result = {
      scenario_id: 'scenario-empty', execution_mode: 'edited_plan',
      status: 'pass', verification: [],
    }
    expect(() => validateEditedPlanResult(result, { id: 'scenario-empty', checks: [] }))
      .toThrow(/no authored checks/i)
  })
})
