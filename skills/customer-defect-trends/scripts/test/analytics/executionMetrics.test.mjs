import { describe, expect, it } from 'vitest'
import { buildExecutionMetrics } from '../../lib/analytics/executionMetrics.mjs'

const context = Object.freeze({ snapshotId: 'snap-s4', sourceDigests: { execution: 'abc' }, cohortId: '25.12' })
const byId = (metrics) => Object.fromEntries(metrics.map((metric) => [metric.metricId, metric]))

describe('S4 execution metrics', () => {
  it('computes confirmed detection yield from confirmed families and completed attempts only', () => {
    const metrics = byId(buildExecutionMetrics({
      ...context,
      attempts: [
        { id: 'a-pass', result: 'passed' },
        { id: 'a-fail', result: 'failed', confirmedFamilyId: 'F-1' },
        { id: 'a-skip', result: 'skipped', confirmedFamilyId: 'F-2' },
      ],
      inventory: { status: 'complete' },
    }))
    expect(metrics['confirmed-test-detection-yield']).toMatchObject({
      status: 'computed', value: 1 / 2,
      numerator: { ids: ['F-1'], count: 1 },
      denominator: { ids: ['a-fail', 'a-pass'], count: 2 },
    })
  })

  it('uses distinct confirmed family IDs for the numerator even when retries repeat a family', () => {
    const metrics = byId(buildExecutionMetrics({
      ...context,
      attempts: [
        { id: 'retry-1', result: 'failed', confirmedFamilyId: 'F-1' },
        { id: 'retry-2', result: 'failed', confirmedFamilyId: 'F-1', rerunOf: 'retry-1' },
        { id: 'pass', result: 'passed' },
      ],
      inventory: { status: 'complete' },
    }))
    expect(metrics['confirmed-test-detection-yield']).toMatchObject({
      value: 1 / 3,
      numerator: { ids: ['F-1'], count: 1 },
      denominator: { ids: ['pass', 'retry-1', 'retry-2'], count: 3 },
    })
  })

  it('withholds yield for an incomplete inventory and infrastructure share without classified failures', () => {
    const metrics = byId(buildExecutionMetrics({
      ...context,
      attempts: [{ id: 'a-infra', result: 'failed', failureKind: 'infrastructure' }],
      inventory: { status: 'truncated' },
    }))
    expect(metrics['confirmed-test-detection-yield']).toMatchObject({ status: 'withheld', reason: 'execution-inventory-incomplete', value: null })
    expect(metrics['test-infrastructure-failure-share']).toMatchObject({ status: 'withheld', reason: 'execution-inventory-incomplete', value: null })
  })

  it('computes infrastructure failure share against completed attempts and keeps skips out', () => {
    const metrics = byId(buildExecutionMetrics({
      ...context,
      attempts: [
        { id: 'infra', result: 'failed', failureKind: 'infrastructure' },
        { id: 'product', result: 'failed', failureKind: 'product' },
        { id: 'pass', result: 'passed' },
        { id: 'skip', result: 'skipped', failureKind: 'infrastructure' },
      ],
      inventory: { status: 'complete' },
    }))
    expect(metrics['test-infrastructure-failure-share']).toMatchObject({
      status: 'computed', value: 1 / 3,
      numerator: { ids: ['infra'], count: 1 },
      denominator: { ids: ['infra', 'pass', 'product'], count: 3 },
    })
  })

  it('withholds execution rates when a completed attempt has no durable identity', () => {
    const metrics = byId(buildExecutionMetrics({
      ...context,
      attempts: [
        { id: 'identified', result: 'passed' },
        { result: 'failed', confirmedFamilyId: 'F-1' },
      ],
      inventory: { status: 'complete' },
    }))

    expect(metrics['confirmed-test-detection-yield']).toMatchObject({
      status: 'withheld',
      reason: 'missing-attempt-identity',
      value: null,
    })
    expect(metrics['test-infrastructure-failure-share']).toMatchObject({
      status: 'withheld',
      reason: 'missing-attempt-identity',
      value: null,
    })
  })

  it('deduplicates attempt membership and confirmed-family membership by durable ID', () => {
    const metrics = byId(buildExecutionMetrics({
      ...context,
      attempts: [
        { id: 'attempt-1', result: 'failed', failureKind: 'infrastructure', confirmedFamilyId: 'F-1' },
        { id: 'attempt-1', status: 'fail', failureKind: 'infrastructure', confirmedFamilyId: 'F-1' },
        { id: 'attempt-2', result: 'failed', failureKind: 'product', confirmedFamilyId: 'F-2' },
      ],
      inventory: { status: 'complete' },
    }))

    expect(metrics['confirmed-test-detection-yield']).toMatchObject({
      value: 1,
      numerator: { ids: ['F-1', 'F-2'], count: 2 },
      denominator: { ids: ['attempt-1', 'attempt-2'], count: 2 },
    })
    expect(metrics['test-infrastructure-failure-share']).toMatchObject({
      value: 1 / 2,
      numerator: { ids: ['attempt-1'], count: 1 },
      denominator: { ids: ['attempt-1', 'attempt-2'], count: 2 },
    })
  })

  it('withholds execution rates when one attempt identity has conflicting records', () => {
    const metrics = byId(buildExecutionMetrics({
      ...context,
      attempts: [
        { id: 'attempt-1', result: 'failed', failureKind: 'infrastructure', confirmedFamilyId: 'F-1' },
        { id: 'attempt-1', result: 'skipped', failureKind: null, confirmedFamilyId: null },
      ],
      inventory: { status: 'complete' },
    }))

    expect(metrics['confirmed-test-detection-yield']).toMatchObject({
      status: 'withheld',
      reason: 'conflicting-attempt-identity',
      value: null,
    })
    expect(metrics['test-infrastructure-failure-share']).toMatchObject({
      status: 'withheld',
      reason: 'conflicting-attempt-identity',
      value: null,
    })
  })

  it('infrastructure denominator includes actual blocked attempts while detection uses applicable completed attempts', () => {
    const attempts = Object.freeze([
      Object.freeze({ id: 'a1', result: 'passed', applicable: true }),
      Object.freeze({ id: 'a2', result: 'failed', applicable: true, confirmedFamilyId: 'f1' }),
      Object.freeze({ id: 'a3', result: 'passed', applicable: true }),
      Object.freeze({ id: 'a4', result: 'started', failureKind: 'infrastructure' }),
      Object.freeze({ id: 'a-skip', result: 'skipped', failureKind: 'infrastructure' }),
      Object.freeze({ id: 'a-never', result: 'never-attempted' }),
    ])
    const before = JSON.stringify(attempts)
    const metrics = byId(buildExecutionMetrics({
      ...context,
      attempts,
      inventory: { status: 'complete' },
    }))
    expect(metrics['test-infrastructure-failure-share']).toMatchObject({
      status: 'computed',
      value: 1 / 4,
      numerator: { ids: ['a4'], count: 1 },
      denominator: { ids: ['a1', 'a2', 'a3', 'a4'], count: 4 },
    })
    expect(metrics['confirmed-test-detection-yield']).toMatchObject({
      status: 'computed',
      value: 1 / 3,
      numerator: { ids: ['f1'], count: 1 },
      denominator: { ids: ['a1', 'a2', 'a3'], count: 3 },
    })
    const retried = byId(buildExecutionMetrics({
      ...context,
      attempts: [
        ...attempts,
        { id: 'a2-retry', result: 'failed', applicable: true, confirmedFamilyId: 'f1' },
      ],
      inventory: { status: 'complete' },
    }))
    expect(retried['confirmed-test-detection-yield'].denominator.ids).toEqual(['a1', 'a2', 'a2-retry', 'a3'])
    expect(retried['confirmed-test-detection-yield'].numerator).toEqual({ ids: ['f1'], count: 1 })
    expect(retried['test-infrastructure-failure-share'].denominator.ids).toEqual(['a1', 'a2', 'a2-retry', 'a3', 'a4'])
    expect(JSON.stringify(attempts)).toBe(before)
  })
})
