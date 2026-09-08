import { describe, expect, it } from 'vitest'
import { joinPlanToAttempts, summarizeExecuted, summarizePlanned } from '../../lib/evidence/execution.mjs'

const scenario = {
  id: 'run-old:1',
  title: 'Scenario: login',
  planId: 'run-old',
  featureKey: 'BCIN-1',
}

describe('plan-to-attempt join', () => {
  it('joins a planned scenario to a matching attempt and leaves planned-only unknown', () => {
    const plannedOnly = { ...scenario, id: 'run-old:2', title: 'Scenario: export' }
    const joins = joinPlanToAttempts({
      scenarios: [scenario, plannedOnly],
      attempts: [{
        id: 'attempt-1',
        scenarioId: 'run-old:1',
        planId: 'run-old',
        featureKey: 'BCIN-1',
        result: 'passed',
      }],
    })
    expect(joins[0].executedStatus).toBe('supported')
    expect(joins[0].attempt.id).toBe('attempt-1')
    expect(joins[1].executedStatus).toBe('unknown')
    expect(joins[1].attempt).toBeNull()
    expect(summarizePlanned({ scenarios: [scenario, plannedOnly] }).status).toBe('supported')
    expect(summarizeExecuted(joins).status).toBe('partial')
  })

  it('missing attempt identity stays executed unknown', () => {
    const joins = joinPlanToAttempts({
      scenarios: [scenario],
      attempts: [{
        scenarioId: 'run-old:1',
        planId: 'run-old',
        result: 'passed',
      }],
    })
    expect(joins[0].executedStatus).toBe('unknown')
    expect(joins[0].reason).toBe('missing-attempt-identity')
    expect(summarizeExecuted(joins).status).toBe('unknown')
  })

  it('a plan is not an execution', () => {
    expect(summarizeExecuted(joinPlanToAttempts({
      scenarios: [scenario],
      attempts: [],
    })).status).toBe('unknown')
  })
})
