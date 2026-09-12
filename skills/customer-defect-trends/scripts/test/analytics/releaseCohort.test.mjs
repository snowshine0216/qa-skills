import { describe, expect, it } from 'vitest'
import { buildReleaseCohort } from '../../lib/analytics/releaseCohort.mjs'
import { computeAnalytics } from '../../lib/analytics/compute.mjs'

const byMetricId = (metrics) => Object.fromEntries(metrics.map((row) => [row.metricId, row]))
const byChangeId = (changes) => Object.fromEntries(changes.map((row) => [row.changeId, row]))
const customerFindings = (findings) => findings.filter((row) => row.channel === 'customer')
const observedEscapes = (metrics) => byMetricId(metrics)['changes-with-observed-escapes']

const PILOT = Object.freeze({
  features: Object.freeze([
    Object.freeze({ featureKey: 'FEAT-1' }),
    Object.freeze({ featureKey: 'FEAT-2' }),
  ]),
  testDefects: Object.freeze([
    Object.freeze({ key: 'T-1' }),
    Object.freeze({ key: 'T-2' }),
    Object.freeze({ key: 'T-3' }),
  ]),
  customerDefects: Object.freeze([
    Object.freeze({ key: 'C-1' }),
    Object.freeze({ key: 'C-2' }),
  ]),
  release: '25.12',
})

const withIntroductions = (introductions) => ({
  ...PILOT,
  introductions,
})

describe('buildReleaseCohort', () => {
  it('builds certified unresolved Feature census and disjoint findings for computeAnalytics', () => {
    const before = JSON.stringify(PILOT)
    const input = buildReleaseCohort(PILOT)
    expect(input.census.changes).toHaveLength(2)
    expect(input.findings).toHaveLength(5)
    expect(input.census.status).toBe('certified')
    expect(input.census.cohortId).toBe('jira-release-25.12')
    expect(input.census.membership).toEqual(expect.objectContaining({
      nAll: 2,
      nUnresolved: 2,
    }))
    expect(input.census.changes.map((row) => row.changeId)).toEqual(['FEAT-1', 'FEAT-2'])
    expect(input.census.changes.every((row) => row.outcome === 'unresolved')).toBe(true)
    expect(input.census.changes.every((row) => row.knownCustomerEscape === 'unresolved')).toBe(true)
    expect(input.census.changes.every((row) => row.deliveredAt === '2025-12-01T00:00:00.000Z')).toBe(true)
    expect(input.cutoffAt).toBe('2025-12-31T00:00:00.000Z')
    expect(input.findings.filter((row) => row.channel === 'test')).toEqual([
      expect.objectContaining({ id: 'T-1', beforeRelease: true, linkedChangeIds: [] }),
      expect.objectContaining({ id: 'T-2', beforeRelease: true, linkedChangeIds: [] }),
      expect.objectContaining({ id: 'T-3', beforeRelease: true, linkedChangeIds: [] }),
    ])
    expect(input.findings.filter((row) => row.channel === 'customer')).toEqual([
      expect.objectContaining({ id: 'C-1', linkedChangeIds: [] }),
      expect.objectContaining({ id: 'C-2', linkedChangeIds: [] }),
    ])
    expect(input.findings.every((row) => (row.aliases ?? []).length === 0)).toBe(true)

    const result = computeAnalytics(input)
    const rows = byMetricId(result.metrics)
    expect(rows['released-change-volume'].status).toBe('computed')
    expect(rows['released-change-volume'].value).toBe(2)
    expect(result.overlap.tCount).toBe(3)
    expect(result.overlap.cCount).toBe(2)
    expect(result.overlap.oCount).toBe(0)
    expect(rows['test-customer-defect-ratio']).toMatchObject({
      status: 'withheld',
      value: null,
      reason: 'missing-confirmed-family-link-and-timing-evidence',
    })
    expect(JSON.stringify(PILOT)).toBe(before)
  })

  it('derives deliveredAt and cohortId from a general YY.MM release', () => {
    const features = [{ featureKey: 'FEAT-9' }]
    const before = JSON.stringify(features)
    const input = buildReleaseCohort({
      features,
      testDefects: [],
      customerDefects: [],
      release: '26.01',
    })
    expect(input.census.cohortId).toBe('jira-release-26.01')
    expect(input.census.changes[0].deliveredAt).toBe('2026-01-01T00:00:00.000Z')
    expect(input.cutoffAt).toBe('2026-01-31T00:00:00.000Z')
    expect(JSON.stringify(features)).toBe(before)
  })

  it('leaves leftover untagged C unresolved and withholds changes-with-observed-escapes', () => {
    const source = withIntroductions([])
    const before = JSON.stringify(source)
    const input = buildReleaseCohort(source)
    expect(input.census.changes.every((row) => row.outcome === 'unresolved')).toBe(true)
    expect(input.census.membership).toEqual(expect.objectContaining({
      nAll: 2,
      nEscape: 0,
      nNoKnownEscape: 0,
      nUnresolved: 2,
    }))
    expect(customerFindings(input.findings)).toEqual([
      expect.objectContaining({ id: 'C-1', linkedChangeIds: [] }),
      expect.objectContaining({ id: 'C-2', linkedChangeIds: [] }),
    ])

    const escapes = observedEscapes(computeAnalytics(input).metrics)
    expect(escapes.value).toBeNull()
    expect(['withheld', 'uncertified']).toContain(escapes.status)
    expect(escapes.reason).toEqual(expect.any(String))
    expect(escapes.reason.length).toBeGreaterThan(0)
    expect(escapes.status === 'computed' && escapes.value === 0).toBe(false)
    expect(JSON.stringify(source)).toBe(before)
  })

  it('labels an in-cohort Feature as escape while leftover C keeps the other unresolved', () => {
    const introductions = Object.freeze([
      Object.freeze({ key: 'C-1', decision: 'in-cohort', introducedByFeature: 'FEAT-1' }),
    ])
    const source = withIntroductions(introductions)
    const before = JSON.stringify(source)
    const input = buildReleaseCohort(source)
    const rows = byChangeId(input.census.changes)
    expect(rows['FEAT-1']).toMatchObject({
      outcome: 'escape',
      knownCustomerEscape: true,
    })
    expect(rows['FEAT-2']).toMatchObject({
      outcome: 'unresolved',
      knownCustomerEscape: 'unresolved',
    })
    expect(input.census.membership).toEqual(expect.objectContaining({
      nAll: 2,
      nEscape: 1,
      nNoKnownEscape: 0,
      nUnresolved: 1,
    }))
    expect(customerFindings(input.findings)).toEqual([
      expect.objectContaining({ id: 'C-1', linkedChangeIds: ['FEAT-1'] }),
      expect.objectContaining({ id: 'C-2', linkedChangeIds: [] }),
    ])

    const escapes = observedEscapes(computeAnalytics(input).metrics)
    expect(escapes.status).toBe('withheld')
    expect(escapes.reason).toBe('unresolved-outcomes')
    expect(escapes.value).toBeNull()
    expect(escapes.numerator.ids).toContain('FEAT-1')
    expect(escapes.denominator.count).toBe(1)
    expect(escapes.denominator.ids).toContain('FEAT-1')
    expect(escapes.denominator.ids).not.toContain('FEAT-2')
    expect(escapes.missingness.ids).toContain('FEAT-2')
    expect(JSON.stringify(source)).toBe(before)
  })

  it('labels every Feature no-known-escape when all C are accepted not-in-cohort', () => {
    const introductions = Object.freeze([
      Object.freeze({ key: 'C-1', decision: 'not-in-cohort', introducedByFeature: null }),
      Object.freeze({ key: 'C-2', decision: 'not-in-cohort', introducedByFeature: null }),
    ])
    const source = withIntroductions(introductions)
    const before = JSON.stringify(source)
    const input = buildReleaseCohort(source)
    expect(input.census.changes.every((row) => row.outcome === 'no-known-escape')).toBe(true)
    expect(input.census.changes.every((row) => row.knownCustomerEscape === false)).toBe(true)
    expect(input.census.membership).toEqual(expect.objectContaining({
      nAll: 2,
      nEscape: 0,
      nNoKnownEscape: 2,
      nUnresolved: 0,
    }))
    expect(customerFindings(input.findings).every((row) => row.linkedChangeIds.length === 0)).toBe(true)

    const escapes = observedEscapes(computeAnalytics(input).metrics)
    expect(escapes.status).toBe('withheld')
    expect(escapes.reason).toBe('unresolved-outcomes')
    expect(escapes.value).toBeNull()
    expect(escapes.denominator.count).toBe(0)
    expect(JSON.stringify(source)).toBe(before)
  })

  it('does not auto-accept unresolved introduction drafts', () => {
    const introductions = Object.freeze([
      Object.freeze({ key: 'C-1', decision: 'unresolved', introducedByFeature: 'FEAT-1' }),
      Object.freeze({ key: 'C-2', decision: 'unresolved', introducedByFeature: null }),
    ])
    const source = withIntroductions(introductions)
    const before = JSON.stringify(source)
    const input = buildReleaseCohort(source)
    expect(input.census.changes.every((row) => row.outcome === 'unresolved')).toBe(true)
    expect(input.census.changes.every((row) => row.outcome !== 'escape')).toBe(true)
    expect(input.census.changes.every((row) => row.outcome !== 'no-known-escape')).toBe(true)
    expect(customerFindings(input.findings)).toEqual([
      expect.objectContaining({ id: 'C-1', linkedChangeIds: [] }),
      expect.objectContaining({ id: 'C-2', linkedChangeIds: [] }),
    ])

    const escapes = observedEscapes(computeAnalytics(input).metrics)
    expect(escapes.value).toBeNull()
    expect(['withheld', 'uncertified']).toContain(escapes.status)
    expect(JSON.stringify(source)).toBe(before)
  })

  it('does not count lineage outside the report-build customer population as an escape', () => {
    const source = Object.freeze({
      features: Object.freeze([
        Object.freeze({ featureKey: 'BCIN-9122' }),
        Object.freeze({ featureKey: 'FEAT-B' }),
      ]),
      testDefects: Object.freeze([]),
      customerDefects: Object.freeze([]),
      release: '25.11',
      lineage: Object.freeze([
        Object.freeze({
          key: 'BCIN-6936',
          source: Object.freeze({ kind: 'feature', id: 'BCIN-9122', release: '25.11' }),
        }),
      ]),
    })
    const before = JSON.stringify(source)
    const input = buildReleaseCohort(source)
    const rows = byChangeId(input.census.changes)
    expect(rows['BCIN-9122']).toMatchObject({ outcome: 'no-known-escape', knownCustomerEscape: false })
    expect(rows['FEAT-B']).toMatchObject({
      outcome: 'no-known-escape',
      knownCustomerEscape: false,
    })
    expect(input.census.membership).toEqual(expect.objectContaining({
      nAll: 2,
      nEscape: 0,
      nNoKnownEscape: 2,
      nUnresolved: 0,
    }))
    expect(customerFindings(input.findings)).toEqual([])
    expect(JSON.stringify(source)).toBe(before)
  })

  it('marks the selected Feature as an escape from an earlier report-build lineage link', () => {
    const input = buildReleaseCohort({
      release: '25.11',
      features: [{ featureKey: 'FEAT-11' }],
      testDefects: [{ key: 'TEST-11', parentKey: 'FEAT-11' }],
      customerDefects: [{ key: 'CUSTOMER-12', reportBuild: '25.12' }],
      lineage: [{
        key: 'CUSTOMER-12',
        source: { kind: 'feature', id: 'FEAT-11', release: '25.11' },
      }],
    })
    expect(byChangeId(input.census.changes)['FEAT-11']).toMatchObject({
      outcome: 'escape',
      knownCustomerEscape: true,
    })
    const metrics = byMetricId(computeAnalytics(input).metrics)
    expect(metrics['test-customer-defect-ratio']).toMatchObject({
      status: 'withheld',
      reason: 'missing-confirmed-family-link-and-timing-evidence',
    })
  })

  it('does not mark a 25.12 Feature escape from lineage pointing at BCIN-9122', () => {
    const source = Object.freeze({
      features: Object.freeze([Object.freeze({ featureKey: 'FEAT-1' })]),
      testDefects: Object.freeze([]),
      customerDefects: Object.freeze([Object.freeze({ key: 'C-1' })]),
      release: '25.12',
      introductions: Object.freeze([
        Object.freeze({ key: 'C-1', decision: 'not-in-cohort', introducedByFeature: null }),
      ]),
      lineage: Object.freeze([
        Object.freeze({
          key: 'C-1',
          source: Object.freeze({ kind: 'feature', id: 'BCIN-9122', release: '25.11' }),
        }),
      ]),
    })
    const before = JSON.stringify(source)
    const input = buildReleaseCohort(source)
    expect(byChangeId(input.census.changes)['FEAT-1']).toMatchObject({
      outcome: 'no-known-escape',
      knownCustomerEscape: false,
    })
    expect(customerFindings(input.findings)).toEqual([
      expect.objectContaining({ id: 'C-1', linkedChangeIds: [] }),
    ])
    expect(JSON.stringify(source)).toBe(before)
  })
})
