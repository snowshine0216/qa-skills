import { describe, expect, it } from 'vitest'
import { selectEligibleContrastUnits } from '../../lib/analytics/eligibility.mjs'
import { eligibleContrastRows } from '../../lib/investigation/assemble.mjs'
import {
  AFTER_CUTOFF,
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

const idsOf = (rows) => rows.map((row) => row.id)

const censusArgs = (fields) => ({
  windowDays: WINDOW_DAYS,
  asOf: AS_OF,
  cutoffAt: CUTOFF_AT,
  proofCoverage: 'census',
  ...fields,
})

describe('selectEligibleContrastUnits', () => {
  it('blocks comparative interpretation for unknown overlap or zero controls', () => {
    expect(selectEligibleContrastUnits({ proofCoverage: 'complete', overlapStatus: 'unknown' }))
      .toMatchObject({ status: 'not-evaluable', reason: 'unknown-overlap' })
    expect(selectEligibleContrastUnits({ proofCoverage: 'complete', units: [], factors: [] }))
      .toMatchObject({ status: 'not-evaluable', reason: 'zero-controls' })
  })
  it('QNT-07 immature cohort or incomplete surveillance cannot be an eligible mature negative outcome', () => {
    const deliveredAt = shiftIso(AS_OF, -10)
    const units = freezeUnits([
      unit({
        id: 'young-1',
        deliveredAt,
        observedThrough: AS_OF,
        outcomeSourcesComplete: true,
        attribution: 'none',
        outcome: 'no-known-escape',
        factor: false,
      }),
      unit({
        id: 'unobserved-1',
        deliveredAt: '2026-01-15T00:00:00.000Z',
        observedThrough: null,
        outcomeSourcesComplete: true,
        attribution: 'none',
        outcome: 'no-known-escape',
        factor: false,
      }),
      matureUnit({
        id: 'mature-1',
        outcome: 'no-known-escape',
        factor: false,
      }),
    ])
    const factors = freezeFactors([
      factorMeasure({ id: 'young-1' }),
      factorMeasure({ id: 'unobserved-1' }),
      factorMeasure({ id: 'mature-1' }),
    ])
    const beforeUnits = JSON.stringify(units)
    const beforeFactors = JSON.stringify(factors)
    const result = selectEligibleContrastUnits(censusArgs({ units, factors }))
    expect(idsOf(result.eligible)).toEqual(['mature-1'])
    expect(idsOf(result.eligible)).not.toContain('young-1')
    expect(idsOf(result.eligible)).not.toContain('unobserved-1')
    expect(result.eligible[0].outcome).toBe('no-known-escape')
    expect(result.excluded).toEqual(expect.arrayContaining([
      { id: 'young-1', reason: 'immature' },
      { id: 'unobserved-1', reason: 'unresolved' },
    ]))
    expect(result.eligible.find((row) => row.id === 'young-1')).toBeUndefined()
    expect(units.find((row) => row.id === 'young-1').outcome).toBe('no-known-escape')
    expect(units.find((row) => row.id === 'unobserved-1').outcome).toBe('no-known-escape')
    expect(JSON.stringify(units)).toBe(beforeUnits)
    expect(JSON.stringify(factors)).toBe(beforeFactors)
    expect(result.status).toBe('eligible')
  })

  it('QNT-08 later repair/RCA/regression-test data are rejected as pre-release predictors', () => {
    const units = freezeUnits([
      matureUnit({ id: 'cov-before', factor: true, outcome: 'escape' }),
      matureUnit({ id: 'reg-after', factor: true, outcome: 'escape' }),
      matureUnit({ id: 'mtime-only', factor: true, outcome: 'escape' }),
    ])
    const factors = freezeFactors([
      factorMeasure({
        id: 'cov-before',
        kind: 'coverage-check',
        availableAt: BEFORE_CUTOFF,
      }),
      factorMeasure({
        id: 'reg-after',
        kind: 'regression-test',
        availableAt: AFTER_CUTOFF,
      }),
      factorMeasure({
        id: 'mtime-only',
        kind: 'repair-pr',
        availableAt: null,
        retrievedAt: BEFORE_CUTOFF,
        mtime: BEFORE_CUTOFF,
      }),
    ])
    const beforeUnits = JSON.stringify(units)
    const beforeFactors = JSON.stringify(factors)
    const result = selectEligibleContrastUnits(censusArgs({ units, factors }))
    expect(idsOf(result.eligible)).toEqual(['cov-before'])
    expect(result.eligible[0]).toEqual({
      id: 'cov-before',
      factor: true,
      outcome: 'escape',
    })
    expect(result.excluded).toEqual(expect.arrayContaining([
      { id: 'reg-after', reason: 'post-cutoff-predictor' },
      { id: 'mtime-only', reason: 'missing-availableAt' },
    ]))
    expect(idsOf(result.eligible)).not.toContain('reg-after')
    expect(idsOf(result.eligible)).not.toContain('mtime-only')
    expect(JSON.stringify(units)).toBe(beforeUnits)
    expect(JSON.stringify(factors)).toBe(beforeFactors)
  })

  it('QNT-10 selected-only CDA cases cannot be a population driver denominator', () => {
    const units = freezeUnits([
      matureUnit({ id: 'census-1', factor: true, outcome: 'escape' }),
    ])
    const factors = freezeFactors([
      factorMeasure({ id: 'census-1', availableAt: BEFORE_CUTOFF }),
    ])
    const omitted = selectEligibleContrastUnits({
      units,
      factors,
      windowDays: WINDOW_DAYS,
      asOf: AS_OF,
      cutoffAt: CUTOFF_AT,
    })
    const selectedOnly = selectEligibleContrastUnits({
      units,
      factors,
      windowDays: WINDOW_DAYS,
      asOf: AS_OF,
      cutoffAt: CUTOFF_AT,
      proofCoverage: 'selected-only',
    })
    for (const result of [omitted, selectedOnly]) {
      expect(result.status).toBe('not-evaluable')
      expect(result.reason).toBe('selected-only-denominator')
      expect(result.eligible).toEqual([])
    }
    const census = selectEligibleContrastUnits(censusArgs({ units, factors }))
    expect(census.status).toBe('eligible')
    expect(census.reason).toBeNull()
    expect(census.eligible).toEqual([
      { id: 'census-1', factor: true, outcome: 'escape' },
    ])
    expect(units).toHaveLength(1)
    expect(factors).toHaveLength(1)
  })

  it('inputs frozen/unmutated', () => {
    const units = freezeUnits([
      matureUnit({ id: 'keep-1', factor: false, outcome: 'no-known-escape' }),
    ])
    const factors = freezeFactors([
      factorMeasure({ id: 'keep-1', availableAt: BEFORE_CUTOFF }),
    ])
    const beforeUnits = JSON.stringify(units)
    const beforeFactors = JSON.stringify(factors)
    const result = selectEligibleContrastUnits(censusArgs({ units, factors }))
    result.eligible[0].id = 'mutated'
    result.excluded.push({ id: 'invented', reason: 'immature' })
    expect(JSON.stringify(units)).toBe(beforeUnits)
    expect(JSON.stringify(factors)).toBe(beforeFactors)
    expect(units[0].id).toBe('keep-1')
    expect(factors[0].id).toBe('keep-1')
  })

  it('unknown factor outcome or scope never becomes a nonescape control', () => {
    const units = freezeUnits([
      matureUnit({ id: 'valid-exposed', factor: true, outcome: 'escape', surface: 'Library', artifact: 'A' }),
      matureUnit({ id: 'valid-control', factor: false, outcome: 'no-known-escape', surface: 'Library', artifact: 'A' }),
      matureUnit({ id: 'null-factor', factor: null, outcome: 'no-known-escape', surface: 'Library', artifact: 'A' }),
      matureUnit({ id: 'unknown-outcome', factor: false, outcome: 'unknown', surface: 'Library', artifact: 'A' }),
      matureUnit({ id: 'mixed-surface', factor: false, outcome: 'no-known-escape', surface: 'Web', artifact: 'B' }),
    ])
    const factors = freezeFactors([
      factorMeasure({ id: 'valid-exposed', factor: true }),
      factorMeasure({ id: 'valid-control', factor: false }),
      factorMeasure({ id: 'null-factor', factor: null }),
      factorMeasure({ id: 'unknown-outcome', factor: false }),
      factorMeasure({ id: 'mixed-surface', factor: false }),
    ])
    const beforeUnits = JSON.stringify(units)
    const result = selectEligibleContrastUnits(censusArgs({
      units,
      factors,
      scope: { surface: 'Library', artifact: 'A' },
    }))
    expect(idsOf(result.eligible).sort()).toEqual(['valid-control', 'valid-exposed'])
    expect(result.excluded).toEqual(expect.arrayContaining([
      { id: 'null-factor', reason: 'unknown-factor' },
      { id: 'unknown-outcome', reason: 'unknown-outcome' },
      { id: 'mixed-surface', reason: 'incompatible-scope' },
    ]))
    const rows = eligibleContrastRows(result)
    expect(rows.map((row) => row.id).sort()).toEqual(['valid-control', 'valid-exposed'])
    expect(rows).toEqual(expect.arrayContaining([
      { id: 'valid-exposed', factor: true, outcome: true },
      { id: 'valid-control', factor: false, outcome: false },
    ]))
    expect(rows).toHaveLength(2)
    expect(JSON.stringify(units)).toBe(beforeUnits)
  })
})
