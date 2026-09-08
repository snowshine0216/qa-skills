import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { computeAnalytics } from '../../lib/analytics/compute.mjs'
import {
  analyticsFamiliesPath,
  analyticsMembershipPath,
  analyticsMetricsPath,
  deliveryCensusPath,
} from '../../lib/analytics/paths.mjs'
import { readAnalyticsSnapshot, writeAnalyticsSnapshot } from '../../lib/analytics/write.mjs'
import { digestOf } from '../../lib/delivery/digest.mjs'
import { freezeCensus, outcomeCensus } from './fixtures/cohorts.mjs'
import { GOLDEN_CUTOFF_AT, freezeFindings, goldenFamilies } from './fixtures/families.mjs'

const LEAKAGE = /Acme Fixture Co|INC\d+|SN\d+|customfield_10355|hasServiceNowCase/
const SNAPSHOT = 'snap-a2-write'
const dirs = []

const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-analytics-write-'))
  dirs.push(dir)
  return dir
}

const byMetricId = (metrics) => Object.fromEntries((metrics ?? []).map((row) => [row.metricId, row]))

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('writeAnalyticsSnapshot same-snapshot pin', () => {
  it('QNT-12 membership digest round-trips on the same snapshot with no leakage', async () => {
    const staging = tempRoot()
    const analytics = computeAnalytics({
      findings: freezeFindings(goldenFamilies()),
      census: freezeCensus(outcomeCensus()),
      snapshotId: SNAPSHOT,
      cutoffAt: GOLDEN_CUTOFF_AT,
      sourceDigests: { findings: 'abc' },
    })
    const paths = await writeAnalyticsSnapshot(staging, analytics)
    expect(paths).toContain(analyticsMetricsPath(staging))
    expect(paths).toContain(analyticsFamiliesPath(staging))
    expect(paths).toContain(deliveryCensusPath(staging))
    expect(existsSync(analyticsMembershipPath(staging, 'test-customer-defect-ratio'))).toBe(true)
    const loaded = await readAnalyticsSnapshot(staging)
    expect(loaded.metrics.every((metric) => metric.snapshotId === SNAPSHOT)).toBe(true)
    const ratio = byMetricId(loaded.metrics)['test-customer-defect-ratio']
    const membership = loaded.memberships['test-customer-defect-ratio']
    expect(ratio.numerator.ids).toBeUndefined()
    expect(ratio.numerator.membershipDigest).toBe(digestOf([...membership.numeratorIds].sort()))
    expect(ratio.numerator.count).toBe(membership.numeratorIds.length)
    expect(JSON.stringify(loaded)).not.toMatch(LEAKAGE)
  })

  it('QNT-12 writes snapshotId onto metrics.json even for analytics-input-absent withheld records', async () => {
    const staging = tempRoot()
    await writeAnalyticsSnapshot(staging, {
      absent: true,
      snapshotId: SNAPSHOT,
      reason: 'analytics-input-absent',
    })
    const loaded = await readAnalyticsSnapshot(staging)
    expect(loaded.metrics).not.toBeNull()
    const rows = byMetricId(loaded.metrics)
    expect(rows['released-change-volume'].snapshotId).toBe(SNAPSHOT)
    expect(rows['released-change-volume'].status).toMatch(/uncertified|withheld/)
    expect(rows['released-change-volume'].value).toBeNull()
    expect(rows['observed-escape-share'].status).toBe('withheld')
    expect(rows['observed-escape-share'].reason).toBe('empty-union')
    expect(rows['test-customer-defect-ratio'].status).toBe('withheld')
    expect(rows['known-before-release-escape-share'].status).toBe('withheld')
    expect(rows['customer-first-discovery-share'].status).toBe('deferred')
    expect(JSON.stringify(loaded.metrics)).not.toMatch(LEAKAGE)
  })

  it('rejects unsafe membership metric ids so files cannot leak outside the snapshot', () => {
    const staging = tempRoot()
    expect(() => analyticsMembershipPath(staging, '../escape')).toThrow(/unsafe/)
    expect(() => analyticsMembershipPath(staging, 'a/b')).toThrow(/unsafe/)
    expect(() => analyticsMembershipPath(staging, 'a\\b')).toThrow(/unsafe/)
  })
})
