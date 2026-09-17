import { describe, expect, it } from 'vitest'
import { partitionCoverage } from '../../lib/analytics/coverage.mjs'
import {
  cell,
  executionCells,
  executionChecks,
  freezeCells,
  freezeChecks,
  GOLDEN_CUTOFF_AT,
  goldenRequirementCells,
  METRIC_CONTEXT,
  passCells,
  passChecks,
} from './fixtures/coverage.mjs'

const byMetricId = (metrics) => Object.fromEntries(metrics.map((row) => [row.metricId, row]))
const applicableOf = (checks) => freezeChecks(checks.map((check) => ({ applicable: true, ...check })))

const snapshotOf = (value) => JSON.parse(JSON.stringify(value))

describe('partitionCoverage QNT-05', () => {
  it('QNT-05 golden 10 cells yield 0.6 confirmed, 0.3 unknown, and do not claim 0.9 coverage', () => {
    const requirementCells = goldenRequirementCells()
    const before = snapshotOf(requirementCells)
    const partitioned = partitionCoverage({
      ...METRIC_CONTEXT,
      requirementCells,
      plannedScenarioIds: Object.freeze(['s1', 's2']),
      executedChecks: Object.freeze([
        Object.freeze({ scenarioId: 's1', result: 'passed' }),
        Object.freeze({ scenarioId: 's2', result: 'failed' }),
      ]),
      instrumentedChangedLines: 4,
      eligibleChangedLines: 10,
      coveredChangedLines: 3,
    })

    expect(partitioned.behavioral.A).toBe(6)
    expect(partitioned.behavioral.G).toBe(1)
    expect(partitioned.behavioral.U).toBe(3)
    expect(partitioned.behavioral.Q).toBe(10)
    expect(partitioned.behavioral.confirmedShare).toBe(0.6)
    expect(partitioned.behavioral.U / partitioned.behavioral.Q).toBe(0.3)
    expect(partitioned.behavioral.resolvedShare).toBe(0.7)
    expect(partitioned.behavioral.conditionalShare).toBe(6 / 7)
    expect(partitioned.behavioral.missingnessBounds).toEqual([0.6, 0.9])
    expect(partitioned.behavioral.confirmedShare).not.toBe(0.9)
    expect(partitioned.behavioral.status).not.toBe('complete')
    expect(partitioned.behavioral.reason).not.toMatch(/90%|0\.9/)

    const rows = byMetricId(partitioned.metrics)
    expect(rows['behavioral-plan-coverage'].value).toBe(0.6)
    expect(rows['behavioral-plan-coverage'].status).toBe('computed')
    expect(rows['behavioral-plan-coverage'].value).not.toBe(0.9)
    expect(rows['changed-code-coverage'].value).toBe(3 / 4)
    expect(rows['changed-code-coverage'].denominator.quantity).toBe(4)
    expect(requirementCells).toEqual(before)
  })

  it('QNT-05 partial instrumentation and plan-only execution are not total behavioral coverage', () => {
    const requirementCells = goldenRequirementCells()
    const partitioned = partitionCoverage({
      ...METRIC_CONTEXT,
      requirementCells,
      instrumentedChangedLines: 4,
      eligibleChangedLines: 10,
      coveredChangedLines: 3,
    })
    expect(partitioned.instrumentation).toMatchObject({
      numerator: 4,
      denominator: 10,
      status: 'partial',
      reason: 'partial-instrumentation',
    })
    expect(partitioned.changedCode.status).toBe('partial')
    expect(partitioned.changedCode.reason).toBe('partial-instrumentation')
    expect(partitioned.changedCode.denominator).not.toBe(4)
    expect(partitioned.behavioral.status).not.toBe('complete')

    const planOnly = partitionCoverage({
      ...METRIC_CONTEXT,
      plannedScenarioIds: Object.freeze(['plan-a', 'plan-b', 'plan-c']),
      executedChecks: Object.freeze([
        Object.freeze({ scenarioId: 'plan-a', result: 'passed' }),
        Object.freeze({ scenarioId: 'plan-b', result: 'failed' }),
        Object.freeze({ scenarioId: 'plan-c', result: 'skipped' }),
        Object.freeze({ scenarioId: 'plan-extra', result: 'blocked' }),
        Object.freeze({ scenarioId: 'plan-waived', result: 'waived' }),
        Object.freeze({ scenarioId: 'plan-cancelled', result: 'cancelled' }),
      ]),
    })
    expect(planOnly.planExecution).toMatchObject({
      numerator: 2,
      denominator: 3,
      status: 'plan-execution-completeness',
    })
    expect(planOnly.planExecution.status).not.toBe('complete')
    expect(planOnly.behavioral.status).not.toBe('complete')
    expect(planOnly.behavioral.reason).toBe('no-requirement-inventory')
    const rows = byMetricId(planOnly.metrics)
    expect(rows['behavioral-plan-coverage'].status).toBe('withheld')
    expect(rows['behavioral-plan-coverage'].value).toBeNull()
    expect(rows['behavioral-plan-coverage'].reason).toBe('no-requirement-inventory')
    expect(rows['behavioral-plan-coverage'].eligibility).toBe('not-evaluable')
    expect(rows['applicable-execution-coverage'].status).toBe('withheld')
    expect(rows['applicable-execution-coverage'].reason).toBe('no-requirement-inventory')
    expect(rows['applicable-pass-coverage'].status).toBe('withheld')
  })

  it('QNT-05 applicable execution counts only passed or failed checks against requirement cells', () => {
    const requirementCells = executionCells()
    const executedChecks = applicableOf(executionChecks())
    const beforeCells = snapshotOf(requirementCells)
    const beforeChecks = snapshotOf(executedChecks)
    const partitioned = partitionCoverage({
      ...METRIC_CONTEXT,
      requirementCells,
      executedChecks,
    })
    const rows = byMetricId(partitioned.metrics)
    expect(rows['applicable-execution-coverage'].status).toBe('computed')
    expect(rows['applicable-execution-coverage'].value).toBe(2 / 4)
    expect(rows['applicable-execution-coverage'].numerator.count).toBe(2)
    expect(rows['applicable-execution-coverage'].denominator.count).toBe(4)
    expect(requirementCells).toEqual(beforeCells)
    expect(executedChecks).toEqual(beforeChecks)
  })

  it('QNT-05 applicable pass ignores contradictory failures after cutoffAt', () => {
    const requirementCells = passCells()
    const executedChecks = applicableOf(passChecks())
    const partitioned = partitionCoverage({
      ...METRIC_CONTEXT,
      requirementCells,
      executedChecks,
      cutoffAt: GOLDEN_CUTOFF_AT,
    })
    const rows = byMetricId(partitioned.metrics)
    expect(rows['applicable-pass-coverage'].status).toBe('computed')
    expect(rows['applicable-pass-coverage'].value).toBe(2 / 4)
    expect(rows['applicable-pass-coverage'].numerator.ids).toEqual(['p1', 'p2'])
    expect(rows['applicable-execution-coverage'].value).toBe(1)
  })

  it('execution coverage excludes unknown applicability and incomplete states', () => {
    const requirementCells = freezeCells(Array.from({ length: 10 }, (_, index) => (
      cell(`c${index + 1}`, index < 6 ? 'covered' : index === 6 ? 'gap' : 'unknown')
    )))
    const executedChecks = freezeChecks([
      { id: 'c1', scenarioId: 'c1', result: 'passed', applicable: true, availableAt: '2026-01-15T00:00:00.000Z' },
      { id: 'c2', scenarioId: 'c2', result: 'passed', applicable: 'unknown', availableAt: '2026-01-15T00:00:00.000Z' },
      { id: 'c3', scenarioId: 'c3', result: 'passed', availableAt: '2026-01-15T00:00:00.000Z' },
      { id: 'c4', scenarioId: 'c4', result: 'blocked', applicable: true, availableAt: '2026-01-15T00:00:00.000Z' },
      { id: 'c5', scenarioId: 'c5', result: 'running', applicable: true, availableAt: '2026-01-15T00:00:00.000Z' },
    ])
    const partitioned = partitionCoverage({
      ...METRIC_CONTEXT,
      requirementCells,
      executedChecks,
    })
    const rows = byMetricId(partitioned.metrics)
    expect(rows['applicable-execution-coverage'].denominator.count).toBe(10)
    expect(rows['applicable-execution-coverage'].numerator.ids).toEqual(['c1'])
    expect(rows['applicable-pass-coverage'].numerator.ids).toEqual(['c1'])
    expect(rows['behavioral-plan-coverage'].value).toBe(0.6)
  })

  it('reversed rerun order cannot erase applicable failure', () => {
    const requirementCells = freezeCells([cell('c1', 'covered', { scenarioId: 'c1' })])
    const failFirst = freezeChecks([
      { scenarioId: 'c1', result: 'failed', applicable: true, availableAt: '2026-01-15T11:00:00.000Z' },
      { scenarioId: 'c1', result: 'passed', applicable: true, availableAt: '2026-01-15T10:00:00.000Z' },
    ])
    const passLast = freezeChecks([
      { scenarioId: 'c1', result: 'passed', applicable: true, availableAt: '2026-01-15T10:00:00.000Z' },
      { scenarioId: 'c1', result: 'failed', applicable: true, availableAt: '2026-01-15T11:00:00.000Z' },
    ])
    const first = byMetricId(partitionCoverage({
      ...METRIC_CONTEXT, requirementCells, executedChecks: failFirst, cutoffAt: GOLDEN_CUTOFF_AT,
    }).metrics)
    const second = byMetricId(partitionCoverage({
      ...METRIC_CONTEXT, requirementCells, executedChecks: passLast, cutoffAt: GOLDEN_CUTOFF_AT,
    }).metrics)
    expect(first['applicable-execution-coverage'].numerator.ids).toEqual(['c1'])
    expect(second['applicable-execution-coverage'].numerator.ids).toEqual(['c1'])
    expect(first['applicable-pass-coverage'].numerator.ids).toEqual([])
    expect(second['applicable-pass-coverage'].numerator.ids).toEqual([])
  })
})

const qnt08ZeroOrWithheld = (metric) => {
  expect(metric.numerator.count).toBe(0)
  expect(metric.value === 0 || metric.value == null).toBe(true)
  expect(metric.value).not.toBeGreaterThan(0)
}

describe('partitionCoverage QNT-08', () => {
  it('QNT-08 post-cutoff and mtime-only executedChecks are excluded from applicable coverage numerators', () => {
    const cutoffAt = '2026-02-01T00:00:00.000Z'
    const requirementCells = freezeCells([cell('p1', 'covered')])
    const postCutoffChecks = applicableOf([
      { scenarioId: 'p1', result: 'passed', availableAt: '2026-03-01T00:00:00.000Z' },
    ])
    const mtimeOnlyChecks = applicableOf([
      {
        scenarioId: 'p1',
        result: 'passed',
        availableAt: null,
        retrievedAt: '2026-01-15T00:00:00.000Z',
        mtime: '2026-01-15T00:00:00.000Z',
      },
    ])
    const preCutoffChecks = applicableOf([
      { scenarioId: 'p1', result: 'passed', availableAt: '2026-01-15T00:00:00.000Z' },
    ])
    const beforeCells = snapshotOf(requirementCells)
    const beforePost = snapshotOf(postCutoffChecks)
    const beforeMtime = snapshotOf(mtimeOnlyChecks)
    const beforePre = snapshotOf(preCutoffChecks)

    const postCutoff = byMetricId(partitionCoverage({
      ...METRIC_CONTEXT,
      requirementCells,
      executedChecks: postCutoffChecks,
      cutoffAt,
    }).metrics)
    qnt08ZeroOrWithheld(postCutoff['applicable-pass-coverage'])
    qnt08ZeroOrWithheld(postCutoff['applicable-execution-coverage'])

    const mtimeOnly = byMetricId(partitionCoverage({
      ...METRIC_CONTEXT,
      requirementCells,
      executedChecks: mtimeOnlyChecks,
      cutoffAt,
    }).metrics)
    qnt08ZeroOrWithheld(mtimeOnly['applicable-pass-coverage'])
    qnt08ZeroOrWithheld(mtimeOnly['applicable-execution-coverage'])

    const preCutoff = byMetricId(partitionCoverage({
      ...METRIC_CONTEXT,
      requirementCells,
      executedChecks: preCutoffChecks,
      cutoffAt,
    }).metrics)
    expect(preCutoff['applicable-pass-coverage'].numerator.count).toBe(1)
    expect(preCutoff['applicable-execution-coverage'].numerator.count).toBe(1)
    expect(preCutoff['applicable-pass-coverage'].value).toBe(1)
    expect(preCutoff['applicable-execution-coverage'].value).toBe(1)

    expect(requirementCells).toEqual(beforeCells)
    expect(postCutoffChecks).toEqual(beforePost)
    expect(mtimeOnlyChecks).toEqual(beforeMtime)
    expect(preCutoffChecks).toEqual(beforePre)
  })
})

describe('independent requirement census', () => {
  it('independent requirement census keeps A2 G1 U2 denominator five', () => {
    const requirementCensus = Object.freeze({ ids: Object.freeze(['q1', 'q2', 'q3', 'q4', 'q5']) })
    const requirementCells = freezeCells([
      cell('q1', 'covered'),
      cell('q2', 'covered'),
      cell('q3', 'gap'),
    ])
    const partitioned = partitionCoverage({
      ...METRIC_CONTEXT,
      requirementCensus,
      requirementCells,
    })
    expect(partitioned.behavioral.Q).toBe(5)
    expect(partitioned.behavioral.A).toBe(2)
    expect(partitioned.behavioral.G).toBe(1)
    expect(partitioned.behavioral.U).toBe(2)
    expect(partitioned.behavioral.confirmedShare).toBe(2 / 5)
    expect(partitioned.behavioral.resolvedShare).toBe(3 / 5)
    expect(partitioned.behavioral.conditionalShare).toBe(2 / 3)
    const rows = byMetricId(partitioned.metrics)
    expect(rows['behavioral-plan-coverage'].value).toBe(2 / 5)
    expect(rows['behavioral-plan-coverage'].denominator.ids).toEqual(['q1', 'q2', 'q3', 'q4', 'q5'])
    expect(rows['behavioral-plan-coverage'].denominator.count).toBe(5)
    expect(rows['behavioral-plan-coverage'].status).toBe('computed')

    const empty = partitionCoverage({ ...METRIC_CONTEXT, requirementCensus: { ids: [] }, requirementCells: [] })
    expect(empty.behavioral.Q).toBe(0)
    expect(empty.behavioral.confirmedShare).toBeNull()
    expect(empty.behavioral.resolvedShare).toBeNull()
    expect(empty.behavioral.conditionalShare).toBeNull()
    expect(byMetricId(empty.metrics)['behavioral-plan-coverage'].value).toBeNull()
  })
})
