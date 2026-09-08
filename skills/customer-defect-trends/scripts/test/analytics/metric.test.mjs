import { describe, expect, it } from 'vitest'
import {
  ANALYTICS_SCHEMA_VERSION,
  CALCULATION_VERSION,
  METRIC_DEFINITION_VERSION,
} from '../../lib/analytics/schema.mjs'
import {
  buildMetricRecord,
  membershipRef,
  withholdMetric,
} from '../../lib/analytics/metric.mjs'

const REQUIRED_KEYS = [
  'schemaVersion',
  'metricId',
  'definitionVersion',
  'calculationVersion',
  'snapshotId',
  'populationPolicy',
  'cohortId',
  'unit',
  'numerator',
  'denominator',
  'exclusions',
  'missingness',
  'attributionPolicy',
  'timeAnchor',
  'window',
  'sourceDigests',
  'uncertaintyMethod',
  'eligibility',
  'status',
  'value',
  'reason',
]

const baseFields = () => Object.freeze({
  metricId: 'observed-escape-share',
  snapshotId: 'snap-analytics-1',
  populationPolicy: 'confirmed-defect-families',
  cohortId: 'cohort-1',
  unit: 'share',
  numerator: Object.freeze({ ids: Object.freeze(['fam-a']), count: 1 }),
  denominator: Object.freeze({ ids: Object.freeze(['fam-a', 'fam-b']), count: 2 }),
  exclusions: Object.freeze([]),
  missingness: Object.freeze({ ids: Object.freeze([]), count: 0, reason: null }),
  attributionPolicy: 'global-unique',
  timeAnchor: 'artifact-delivery',
  window: Object.freeze({ days: 60, asOf: '2026-03-01T00:00:00.000Z', mature: true }),
  sourceDigests: Object.freeze({ findings: 'abc' }),
  uncertaintyMethod: 'none-exact-census',
  eligibility: 'eligible',
  status: 'computed',
  value: 0.5,
  reason: null,
})

describe('buildMetricRecord', () => {
  it('copies fields into a new record and does not mutate the frozen input', () => {
    const fields = baseFields()
    const record = buildMetricRecord(fields)
    expect(record).not.toBe(fields)
    for (const key of REQUIRED_KEYS) {
      expect(record).toHaveProperty(key)
    }
    expect(record.schemaVersion).toBe(ANALYTICS_SCHEMA_VERSION)
    expect(record.definitionVersion).toBe(METRIC_DEFINITION_VERSION)
    expect(record.calculationVersion).toBe(CALCULATION_VERSION)
    expect(record.metricId).toBe('observed-escape-share')
    expect(record.value).toBe(0.5)
    expect(record.numerator).not.toBe(fields.numerator)
    expect(record.numerator.ids).not.toBe(fields.numerator.ids)
    record.value = 99
    record.numerator.ids.push('fam-extra')
    expect(fields.value).toBe(0.5)
    expect(fields.numerator.ids).toEqual(['fam-a'])
  })

  it('withholds a rate with a null denominator as null, not 0', () => {
    const fields = Object.freeze({
      ...baseFields(),
      metricId: 'test-customer-defect-ratio',
      unit: 'ratio',
      numerator: Object.freeze({ ids: Object.freeze(['t-1']), count: 1 }),
      denominator: null,
      status: 'computed',
      value: 0,
      reason: null,
    })
    const record = buildMetricRecord(fields)
    expect(record.status).toBe('withheld')
    expect(record.value).toBeNull()
    expect(record.value).not.toBe(0)
    expect(record.reason).toBe('no-denominator')
    expect(fields.status).toBe('computed')
    expect(fields.value).toBe(0)
  })

  it('keeps observed zero computed when numerator is empty and denominator is nonempty', () => {
    const fields = Object.freeze({
      ...baseFields(),
      numerator: Object.freeze({ ids: Object.freeze([]), count: 0 }),
      denominator: Object.freeze({ ids: Object.freeze(['c-1']), count: 1 }),
      status: 'computed',
      value: 0,
      reason: null,
    })
    const record = buildMetricRecord(fields)
    expect(record.status).toBe('computed')
    expect(record.value).toBe(0)
    expect(record.reason).toBeNull()
  })
})

describe('withholdMetric', () => {
  it('builds a withheld record with null value', () => {
    const record = withholdMetric({
      metricId: 'test-customer-defect-ratio',
      reason: 'zero-customer-denominator',
      snapshotId: 'snap-analytics-1',
      unit: 'ratio',
      numerator: { ids: ['t-1'], count: 1 },
      denominator: { ids: [], count: 0 },
    })
    expect(record.status).toBe('withheld')
    expect(record.value).toBeNull()
    expect(record.reason).toBe('zero-customer-denominator')
    expect(record.metricId).toBe('test-customer-defect-ratio')
  })
})

describe('membershipRef', () => {
  it('builds an order-independent membership digest', () => {
    const ids = Object.freeze(['fam-b', 'fam-a'])
    const first = membershipRef(ids, { snapshotId: 'snap-analytics-1', metricId: 'observed-escape-share' })
    const second = membershipRef(['fam-a', 'fam-b'], {
      snapshotId: 'snap-analytics-1',
      metricId: 'observed-escape-share',
    })
    expect(first).toEqual(second)
    expect(first.path).toBe('analytics/memberships/observed-escape-share.json')
    expect(first.count).toBe(2)
    expect(first.membershipDigest).toMatch(/^[a-f0-9]{64}$/)
    expect(ids).toEqual(['fam-b', 'fam-a'])
  })
})
