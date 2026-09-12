import { describe, expect, it } from 'vitest'
import { buildCqtCohort } from '../../lib/analytics/cqtCohort.mjs'
import { computeAnalytics } from '../../lib/analytics/compute.mjs'

const byMetricId = (metrics) => Object.fromEntries(metrics.map((row) => [row.metricId, row]))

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
})

describe('buildCqtCohort', () => {
  it('builds certified unresolved census and disjoint findings for computeAnalytics', () => {
    const before = JSON.stringify(PILOT)
    const input = buildCqtCohort(PILOT)
    expect(input.census.changes).toHaveLength(2)
    expect(input.findings).toHaveLength(5)
    expect(input.census.status).toBe('certified')
    expect(input.census.changes.map((row) => row.changeId)).toEqual(['FEAT-1', 'FEAT-2'])
    expect(input.census.changes.every((row) => row.outcome === 'unresolved')).toBe(true)
    expect(input.census.changes.every((row) => row.knownCustomerEscape === 'unresolved')).toBe(true)
    expect(input.census.changes.every((row) => row.deliveredAt === '2025-12-01T00:00:00.000Z')).toBe(true)
    expect(input.windowDays).toBe(90)
    expect(input.asOf).toBe('2026-09-10T00:00:00.000Z')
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
    for (const id of [
      'test-customer-defect-ratio',
      'observed-escape-share',
      'known-before-release-escape-share',
    ]) {
      expect(rows[id]).toMatchObject({
        status: 'withheld',
        value: null,
        reason: 'missing-confirmed-family-link-and-timing-evidence',
      })
    }
    expect(rows['test-customer-defect-ratio'].missingness.ids).toEqual(['C-1', 'C-2', 'T-1', 'T-2', 'T-3'])
    const knownBefore = rows['known-before-release-escape-share']
    expect(knownBefore.status === 'withheld' || knownBefore.value === 0).toBe(true)
    const escapes = rows['changes-with-observed-escapes']
    expect(escapes.status === 'computed' && escapes.value === 0).toBe(false)
    expect(['uncertified', 'withheld', 'deferred']).toContain(escapes.status)
    expect(escapes.value).not.toBe(0)
    expect(JSON.stringify(PILOT)).toBe(before)
  })

  it('uses injectable asOf and per-feature deliveredAt without mutating arguments', () => {
    const features = [{ featureKey: 'FEAT-9', deliveredAt: '2025-12-15T00:00:00.000Z' }]
    const before = JSON.stringify(features)
    const input = buildCqtCohort({
      features,
      testDefects: [],
      customerDefects: [],
      asOf: '2026-10-01T00:00:00.000Z',
      windowDays: 90,
    })
    expect(input.asOf).toBe('2026-10-01T00:00:00.000Z')
    expect(input.census.window.asOf).toBe('2026-10-01T00:00:00.000Z')
    expect(input.census.changes[0].deliveredAt).toBe('2025-12-15T00:00:00.000Z')
    expect(JSON.stringify(features)).toBe(before)
  })
})
