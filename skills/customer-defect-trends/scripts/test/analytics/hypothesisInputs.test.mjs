import { describe, expect, it } from 'vitest'
import { buildHypothesisInputs } from '../../lib/analytics/hypothesisInputs.mjs'
import {
  AS_OF,
  BEFORE_CUTOFF,
  CUTOFF_AT,
  WINDOW_DAYS,
  factorMeasure,
  freezeFactors,
  freezeUnits,
  matureUnit,
  shiftIso,
  unit,
} from './fixtures/eligibility.mjs'

const PILOTS = Object.freeze([
  'BCIN-6936',
  'BCIN-6968',
  'BCDA-9507',
  'BCDA-8065',
  'BCFR-4871',
  'BCED-4942',
])

const policy = Object.freeze({
  hypothesisId: 'missing-contract-validation',
  unit: 'delivered-change',
  factor: 'contractValidationCovered',
  outcome: 'mature-escape',
  product: 'Library',
  surface: 'Library',
  windowDays: WINDOW_DAYS,
  cutoffAt: CUTOFF_AT,
})

function censusUnit(fields) {
  return matureUnit({
    contractBoundaryChanged: true,
    surface: 'Library',
    artifact: 'A',
    availableAt: BEFORE_CUTOFF,
    ...fields,
  })
}

describe('hypothesis comparison inputs', () => {
  it('comparison rows reconcile four cells and exclude purposive pilot controls', () => {
    const units = freezeUnits([
      censusUnit({ id: 'n11', factor: true, outcome: 'escape', contractValidationCovered: false }),
      censusUnit({ id: 'n10', factor: true, outcome: 'no-known-escape', contractValidationCovered: false }),
      censusUnit({ id: 'n01', factor: false, outcome: 'escape', contractValidationCovered: true }),
      censusUnit({ id: 'n00', factor: false, outcome: 'no-known-escape', contractValidationCovered: true }),
      censusUnit({ id: 'unknown-factor', factor: null, outcome: 'no-known-escape', contractValidationCovered: null }),
      unit({
        id: 'immature',
        deliveredAt: shiftIso(AS_OF, -10),
        observedThrough: AS_OF,
        outcomeSourcesComplete: true,
        attribution: 'none',
        factor: false,
        outcome: 'no-known-escape',
        contractBoundaryChanged: true,
        contractValidationCovered: true,
        surface: 'Library',
        artifact: 'A',
      }),
    ])
    const factors = freezeFactors(units.map((row) => factorMeasure({
      id: row.id,
      factor: row.factor,
      availableAt: BEFORE_CUTOFF,
    })))
    const beforeUnits = JSON.stringify(units)
    const comparison = buildHypothesisInputs({
      hypothesisId: 'missing-contract-validation',
      units,
      factors,
      windowDays: WINDOW_DAYS,
      asOf: AS_OF,
      cutoffAt: CUTOFF_AT,
      proofCoverage: 'census',
      comparisonPolicy: policy,
      inspectedOutcomes: true,
      scope: { surface: 'Library', artifact: 'A' },
    })
    const table = comparison.comparison.table
    const eligibleIds = comparison.eligibility.eligible.map((row) => row.id).sort()
    expect(table.n11 + table.n10 + table.n01 + table.n00).toBe(eligibleIds.length)
    expect(eligibleIds).toEqual(['n00', 'n01', 'n10', 'n11'])
    expect(table.n11).toBe(1)
    expect(table.n10).toBe(1)
    expect(table.n01).toBe(1)
    expect(table.n00).toBe(1)
    expect(comparison.eligibility.excluded).toEqual(expect.arrayContaining([
      { id: 'unknown-factor', reason: 'unknown-factor' },
      { id: 'immature', reason: 'immature' },
    ]))
    expect(comparison.exploratory).toBe(true)
    expect(comparison.policyDigest).toEqual(expect.any(String))
    expect(comparison.policyDigest).toHaveLength(64)
    expect(comparison.comparison.uncertainty.eligibility).toMatchObject({
      status: 'not-evaluable',
      reason: 'inference-not-eligible',
    })
    expect(table.status).toBe('computed')
    expect(JSON.stringify(units)).toBe(beforeUnits)

    const pilots = freezeUnits(PILOTS.map((id) => censusUnit({
      id,
      factor: true,
      outcome: 'escape',
      contractValidationCovered: false,
    })))
    const pilotFactors = freezeFactors(pilots.map((row) => factorMeasure({ id: row.id, factor: true })))
    const selected = buildHypothesisInputs({
      hypothesisId: 'missing-contract-validation',
      units: pilots,
      factors: pilotFactors,
      windowDays: WINDOW_DAYS,
      asOf: AS_OF,
      cutoffAt: CUTOFF_AT,
      proofCoverage: 'selected-only',
      comparisonPolicy: policy,
      selectedIds: PILOTS,
    })
    expect(selected.eligibility.status).toBe('not-evaluable')
    expect(selected.eligibility.reason).toBe('selected-only-denominator')
    expect(selected.comparison.uncertainty.eligibility).toMatchObject({
      status: 'not-evaluable',
      reason: 'inference-not-eligible',
    })
    expect(selected.comparison.table.n11 + selected.comparison.table.n10
      + selected.comparison.table.n01 + selected.comparison.table.n00).toBe(0)
    expect(selected.releaseDenominator).not.toBe(PILOTS.length)
  })
})
