import { describe, expect, it } from 'vitest'
import { classifyCoverage } from '../../lib/delivery/coverage.mjs'

const cell = (id, status) => ({ id, status })

describe('classifyCoverage', () => {
  it('QNT-05 partial instrumentation and known-plan-only execution are not total behavioral coverage', () => {
    const behavioral = classifyCoverage({
      requirementCells: [
        cell('r1', 'covered'),
        cell('r2', 'covered'),
        cell('r3', 'covered'),
        cell('r4', 'covered'),
        cell('r5', 'covered'),
        cell('r6', 'covered'),
        cell('r7', 'gap'),
        cell('r8', 'unknown'),
        cell('r9', 'unknown'),
        cell('r10', 'unknown'),
      ],
      plannedScenarioIds: ['s1', 's2'],
      executedChecks: [
        { scenarioId: 's1', result: 'passed' },
        { scenarioId: 's2', result: 'failed' },
      ],
      instrumentedChangedLines: 4,
      eligibleChangedLines: 10,
    })

    expect(behavioral.behavioral.numerator).toBe(6)
    expect(behavioral.behavioral.denominator).toBe(10)
    expect(behavioral.behavioral.unknown).toBe(3)
    expect(behavioral.behavioral.gap).toBe(1)
    expect(behavioral.behavioral.numerator / behavioral.behavioral.denominator).toBe(0.6)
    expect(behavioral.behavioral.unknown / behavioral.behavioral.denominator).toBe(0.3)
    expect(
      (behavioral.behavioral.numerator + behavioral.behavioral.gap) /
        behavioral.behavioral.denominator,
    ).toBe(0.7)
    expect(behavioral.behavioral.status).not.toBe('complete')
    expect(behavioral.behavioral.reason).not.toMatch(/90%|0\.9/)
    expect(behavioral.instrumentation).toMatchObject({
      numerator: 4,
      denominator: 10,
      status: 'partial',
      reason: 'partial-instrumentation',
    })
    expect(behavioral.changedCode.status).toBe('partial')
    expect(behavioral.changedCode.reason).toBe('partial-instrumentation')
    expect(behavioral.changedCode.denominator).not.toBe(4)
    expect(behavioral.behavioral.status).not.toBe('behavioral-coverage')

    const planOnly = classifyCoverage({
      plannedScenarioIds: ['plan-a', 'plan-b', 'plan-c'],
      executedChecks: [
        { scenarioId: 'plan-a', result: 'passed' },
        { scenarioId: 'plan-b', result: 'failed' },
        { scenarioId: 'plan-c', result: 'skipped' },
        { scenarioId: 'plan-extra', result: 'blocked' },
        { scenarioId: 'plan-waived', result: 'waived' },
        { scenarioId: 'plan-cancelled', result: 'cancelled' },
      ],
    })
    expect(planOnly.planExecution).toMatchObject({
      numerator: 2,
      denominator: 3,
      status: 'plan-execution-completeness',
    })
    expect(planOnly.behavioral.status).not.toBe('behavioral-coverage')
    expect(planOnly.behavioral.status).not.toBe('complete')
    expect(planOnly.behavioral.reason).toBe('no-requirement-inventory')
  })
})
