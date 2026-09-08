import { describe, expect, it } from 'vitest'
import {
  filterPreReleasePredictors,
  separateOutcomeLabels,
} from '../../lib/analytics/predictors.mjs'

const CUTOFF_AT = '2026-02-01T00:00:00.000Z'
const BEFORE_CUTOFF = '2026-01-15T00:00:00.000Z'
const AFTER_CUTOFF = '2026-02-20T00:00:00.000Z'

const measure = (fields) => Object.freeze({
  id: fields.id,
  kind: fields.kind,
  availableAt: Object.prototype.hasOwnProperty.call(fields, 'availableAt') ? fields.availableAt : null,
  retrievedAt: fields.retrievedAt ?? null,
  mtime: fields.mtime ?? null,
  labelAvailableAt: fields.labelAvailableAt ?? null,
  role: fields.role ?? null,
})

const freezeMeasures = (rows) => Object.freeze(rows.map((row) => Object.freeze({ ...row })))

const idsOf = (rows) => rows.map((row) => row.id)

describe('filterPreReleasePredictors QNT-08', () => {
  it('QNT-08 regression test with availableAt after cutoff is excluded from predictors', () => {
    const measures = freezeMeasures([
      measure({ id: 'cov-before', kind: 'coverage-check', availableAt: BEFORE_CUTOFF }),
      measure({ id: 'reg-after', kind: 'regression-test', availableAt: AFTER_CUTOFF }),
    ])
    const before = JSON.stringify(measures)
    const predictors = filterPreReleasePredictors({ measures, cutoffAt: CUTOFF_AT })
    expect(idsOf(predictors)).toEqual(['cov-before'])
    expect(idsOf(predictors)).not.toContain('reg-after')
    expect(predictors).not.toBe(measures)
    expect(JSON.stringify(measures)).toBe(before)
  })

  it('QNT-08 later RCA label excluded from predictors', () => {
    const measures = freezeMeasures([
      measure({ id: 'cov-before', kind: 'coverage-check', availableAt: BEFORE_CUTOFF }),
      measure({ id: 'rca-after', kind: 'rca-label', availableAt: AFTER_CUTOFF }),
    ])
    const predictors = filterPreReleasePredictors({ measures, cutoffAt: CUTOFF_AT })
    expect(idsOf(predictors)).toEqual(['cov-before'])
    expect(idsOf(predictors)).not.toContain('rca-after')
    expect(measures).toHaveLength(2)
  })

  it('QNT-08 missing availableAt with only mtime/retrievedAt is excluded from predictors', () => {
    const measures = freezeMeasures([
      measure({
        id: 'mtime-only',
        kind: 'coverage-check',
        availableAt: null,
        retrievedAt: BEFORE_CUTOFF,
        mtime: BEFORE_CUTOFF,
      }),
      measure({ id: 'cov-on-cutoff', kind: 'coverage-check', availableAt: CUTOFF_AT }),
    ])
    const predictors = filterPreReleasePredictors({ measures, cutoffAt: CUTOFF_AT })
    expect(idsOf(predictors)).toEqual(['cov-on-cutoff'])
    expect(idsOf(predictors)).not.toContain('mtime-only')
  })

  it('QNT-08 later repair-pr and classifier-label stuffed into measures are dropped', () => {
    const measures = freezeMeasures([
      measure({ id: 'cov-before', kind: 'coverage-check', availableAt: BEFORE_CUTOFF }),
      measure({ id: 'repair-after', kind: 'repair-pr', availableAt: AFTER_CUTOFF }),
      measure({ id: 'class-after', kind: 'classifier-label', availableAt: AFTER_CUTOFF }),
    ])
    const predictors = filterPreReleasePredictors({ measures, cutoffAt: CUTOFF_AT })
    expect(idsOf(predictors)).toEqual(['cov-before'])
    expect(idsOf(predictors)).not.toContain('repair-after')
    expect(idsOf(predictors)).not.toContain('class-after')
  })
})

describe('separateOutcomeLabels QNT-08', () => {
  it('QNT-08 outcome label with labelAvailableAt after cutoff is retained on outcomeLabels', () => {
    const records = freezeMeasures([
      measure({ id: 'cov-before', kind: 'coverage-check', availableAt: BEFORE_CUTOFF }),
      measure({ id: 'reg-after', kind: 'regression-test', availableAt: AFTER_CUTOFF }),
      measure({ id: 'rca-after', kind: 'rca-label', availableAt: AFTER_CUTOFF }),
      measure({
        id: 'out-late',
        kind: 'outcome-label',
        role: 'outcome',
        availableAt: null,
        labelAvailableAt: AFTER_CUTOFF,
      }),
      measure({
        id: 'mtime-only',
        kind: 'coverage-check',
        availableAt: null,
        retrievedAt: BEFORE_CUTOFF,
        mtime: BEFORE_CUTOFF,
      }),
    ])
    const before = JSON.stringify(records)
    const { predictors, outcomeLabels } = separateOutcomeLabels({ records, cutoffAt: CUTOFF_AT })
    expect(idsOf(predictors)).toEqual(['cov-before'])
    expect(idsOf(outcomeLabels)).toEqual(['out-late'])
    expect(outcomeLabels[0].labelAvailableAt).toBe(AFTER_CUTOFF)
    expect(idsOf(predictors)).not.toContain('out-late')
    expect(JSON.stringify(records)).toBe(before)
  })
})
