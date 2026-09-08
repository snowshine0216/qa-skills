import { describe, expect, it } from 'vitest'
import { measureAdoption, measurePreventiveExecution } from '../../lib/prevention/adoption.mjs'
import { freeze } from './fixtures/evaluation.mjs'

const snapshot = (value) => JSON.stringify(value)

const eligibleSubsequent = () => freeze([
  { artifactId: 'a1' },
  { artifactId: 'a2' },
  { artifactId: 'a3' },
  { artifactId: 'a4', notApplied: true },
  { artifactId: 'a5' },
])

describe('QNT-16 Adoption denominator includes every eligible subsequent artifact; evaluation scope/exposure/window frozen before outcomes; incomparable exposure/composition and causal savings are withheld', () => {
  it('QNT-16 keeps unknown eligible artifacts in the adoption denominator', () => {
    const eligible = eligibleSubsequent()
    const applied = freeze([{ artifactId: 'a1' }, { artifactId: 'a2' }])
    const unknownIds = freeze(['a5'])
    const beforeEligible = snapshot(eligible)
    const beforeApplied = snapshot(applied)
    const beforeUnknown = snapshot(unknownIds)

    const record = measureAdoption({
      eligibleSubsequent: eligible,
      applied,
      unknownIds,
      snapshotId: 'snap-adoption-1',
      sourceDigests: { actions: 'digest-a' },
      window: { days: 60, asOf: '2026-04-01T00:00:00.000Z' },
    })

    expect(record.metricId).toBe('control-adoption')
    expect(record.unit).toBe('share')
    expect(record.status).toBe('computed')
    expect(record.denominator.count).toBe(5)
    expect(record.denominator.ids).toEqual(['a1', 'a2', 'a3', 'a4', 'a5'])
    expect(record.numerator.count).toBe(2)
    expect(record.numerator.ids).toEqual(['a1', 'a2'])
    expect(record.value).toBe(2 / 5)
    expect(record.denominator.ids).toContain('a5')
    expect(record.missingness.ids).toEqual(['a5'])
    expect(snapshot(eligible)).toBe(beforeEligible)
    expect(snapshot(applied)).toBe(beforeApplied)
    expect(snapshot(unknownIds)).toBe(beforeUnknown)
  })

  it('QNT-16 withholds adoption when the eligible list is empty', () => {
    const eligible = freeze([])
    const applied = freeze([{ artifactId: 'a1' }])
    const beforeEligible = snapshot(eligible)
    const record = measureAdoption({ eligibleSubsequent: eligible, applied })
    expect(record.metricId).toBe('control-adoption')
    expect(record.status).toBe('withheld')
    expect(record.value).toBeNull()
    expect(record.reason).toBe('no-denominator')
    expect(snapshot(eligible)).toBe(beforeEligible)
  })

  it('QNT-16 measures preventive execution with the same share pattern on cells', () => {
    const requiredCells = freeze([
      { cellId: 'c1' },
      { id: 'c2' },
      'c3',
    ])
    const executedCells = freeze([{ cellId: 'c1' }])
    const beforeRequired = snapshot(requiredCells)
    const record = measurePreventiveExecution({ requiredCells, executedCells })
    expect(record.metricId).toBe('applicable-preventive-execution')
    expect(record.unit).toBe('share')
    expect(record.denominator.count).toBe(3)
    expect(record.numerator.count).toBe(1)
    expect(record.value).toBe(1 / 3)
    expect(snapshot(requiredCells)).toBe(beforeRequired)
  })
})
