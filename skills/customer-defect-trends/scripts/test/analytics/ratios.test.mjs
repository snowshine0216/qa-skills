import { describe, expect, it } from 'vitest'
import { joinDefectFamilies, partitionFamilies } from '../../lib/analytics/families.mjs'
import { buildRatioMetrics, summarizeOverlap } from '../../lib/analytics/ratios.mjs'
import {
  finding,
  freezeFindings,
  GOLDEN_CUTOFF_AT,
  goldenFamilies,
} from './fixtures/families.mjs'

const byMetricId = (metrics) => Object.fromEntries(metrics.map((row) => [row.metricId, row]))

const ratioContext = {
  snapshotId: 'snap-analytics-1',
  cohortId: 'cohort-1',
  sourceDigests: { findings: 'abc' },
  window: { days: 60, asOf: '2026-03-01T00:00:00.000Z', mature: true },
}

const partitionGolden = () => {
  const findings = freezeFindings(goldenFamilies())
  const families = joinDefectFamilies(findings)
  return { findings, families, parts: partitionFamilies(families, { cutoffAt: GOLDEN_CUTOFF_AT }) }
}

describe('summarizeOverlap and buildRatioMetrics QNT-02', () => {
  it('QNT-02 golden T=20 C=5 O=2 yields union 23, ratio 4, escapeShare 5/23, known-before-release 2/5', () => {
    const { parts, findings } = partitionGolden()
    expect(parts.T).toHaveLength(20)
    expect(parts.C).toHaveLength(5)
    expect(parts.O).toHaveLength(2)
    const summary = summarizeOverlap(parts)
    expect(summary.tCount).toBe(20)
    expect(summary.cCount).toBe(5)
    expect(summary.oCount).toBe(2)
    expect(summary.unionCount).toBe(23)
    expect(summary.ratio).toBe(4)
    expect(summary.escapeShare).toBe(5 / 23)
    expect(summary.escapeShare).not.toBe(0.217)
    expect(summary.knownBeforeReleaseShare).toBe(2 / 5)
    expect(summary.customerFirstShare).toBeNull()
    const metrics = buildRatioMetrics({ ...ratioContext, ...parts })
    const rows = byMetricId(metrics)
    expect(rows['test-customer-defect-ratio'].value).toBe(4)
    expect(rows['test-customer-defect-ratio'].status).toBe('computed')
    expect(rows['observed-escape-share'].value).toBe(5 / 23)
    expect(rows['known-before-release-escape-share'].value).toBe(2 / 5)
    expect(findings.length).toBeGreaterThan(25)
  })

  it('QNT-02 duplicate aliases in the golden fixture do not inflate T/C/O', () => {
    const { findings, parts } = partitionGolden()
    const testFindings = findings.filter((row) => row.channel === 'test' && row.confirmed)
    const customerFindings = findings.filter((row) => row.channel === 'customer' && row.confirmed)
    expect(testFindings.length).toBeGreaterThan(parts.T.length)
    expect(customerFindings.length).toBeGreaterThan(parts.C.length)
    expect(parts.T).toHaveLength(20)
    expect(parts.C).toHaveLength(5)
    expect(parts.O).toHaveLength(2)
    expect(summarizeOverlap(parts).unionCount).toBe(23)
  })

  it('QNT-02 customer-first-discovery-share is deferred with null value and no computed rate', () => {
    const { parts } = partitionGolden()
    const summary = summarizeOverlap(parts)
    expect(summary.customerFirstShare).toBeNull()
    const metrics = buildRatioMetrics({ ...ratioContext, ...parts })
    const metric = byMetricId(metrics)['customer-first-discovery-share']
    expect(metric.status).toBe('deferred')
    expect(metric.value).toBeNull()
    expect(metric.reason).toBe('customer-first-discovery-deferred')
    expect(metric).not.toHaveProperty('customerFirstShare')
    expect(JSON.stringify(metric)).not.toMatch(/"value":[0-9]/)
    expect(metrics).toHaveLength(4)
  })
})

describe('ratio missingness QNT-03', () => {
  it('withholds matched-family rates when raw source counts lack confirmed family links and timing', () => {
    const rows = byMetricId(buildRatioMetrics({
      ...ratioContext,
      T: ['TEST-1'],
      C: ['CUSTOMER-1'],
      O: [],
      eligibility: {
        status: 'unsupported',
        missingIds: ['TEST-1', 'CUSTOMER-1'],
        reason: 'missing-confirmed-family-link-and-timing-evidence',
      },
    }))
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
      expect(rows[id].missingness).toMatchObject({
        ids: ['CUSTOMER-1', 'TEST-1'],
        count: 2,
      })
    }
  })

  it('QNT-03 C=0 T=4 withholds T/C and known-before-release, computes escape share 0, not Infinity', () => {
    const findings = freezeFindings(Array.from({ length: 4 }, (_, index) => finding({
      id: `T-ONLY-${index + 1}`,
      channel: 'test',
    })))
    const parts = partitionFamilies(joinDefectFamilies(findings), { cutoffAt: GOLDEN_CUTOFF_AT })
    expect(parts.T).toHaveLength(4)
    expect(parts.C).toHaveLength(0)
    expect(parts.O).toHaveLength(0)
    const summary = summarizeOverlap(parts)
    expect(summary.tCount).toBe(4)
    expect(summary.cCount).toBe(0)
    expect(summary.ratio).toBeNull()
    expect(summary.escapeShare).toBe(0)
    expect(summary.knownBeforeReleaseShare).toBeNull()
    const rows = byMetricId(buildRatioMetrics({ ...ratioContext, ...parts }))
    const ratio = rows['test-customer-defect-ratio']
    expect(ratio.status).toBe('withheld')
    expect(ratio.reason).toBe('zero-customer-denominator')
    expect(ratio.value).toBeNull()
    expect(ratio.value).not.toBe(Infinity)
    expect(ratio.numerator.count).toBe(4)
    expect(rows['known-before-release-escape-share'].status).toBe('withheld')
    expect(rows['known-before-release-escape-share'].reason).toBe('zero-customer-denominator')
    expect(rows['known-before-release-escape-share'].value).toBeNull()
    expect(rows['observed-escape-share'].status).toBe('computed')
    expect(rows['observed-escape-share'].value).toBe(0)
    expect(rows['observed-escape-share'].reason).toBeNull()
  })

  it('QNT-03 T=0 C=0 O=0 withholds ratio and empty-union escape share, not invented 0 quality', () => {
    const summary = summarizeOverlap({ T: [], C: [], O: [] })
    expect(summary.unionCount).toBe(0)
    expect(summary.ratio).toBeNull()
    expect(summary.escapeShare).toBeNull()
    expect(summary.knownBeforeReleaseShare).toBeNull()
    const rows = byMetricId(buildRatioMetrics({ ...ratioContext, T: [], C: [], O: [] }))
    expect(rows['test-customer-defect-ratio'].status).toBe('withheld')
    expect(rows['test-customer-defect-ratio'].value).toBeNull()
    expect(rows['test-customer-defect-ratio'].reason).toBe('zero-customer-denominator')
    expect(rows['observed-escape-share'].status).toBe('withheld')
    expect(rows['observed-escape-share'].value).toBeNull()
    expect(rows['observed-escape-share'].reason).toBe('empty-union')
    expect(rows['known-before-release-escape-share'].status).toBe('withheld')
    expect(rows['known-before-release-escape-share'].value).toBeNull()
  })

  it('QNT-03 empty findings yield empty families and withheld ratios, not a thrown error', () => {
    expect(() => joinDefectFamilies([])).not.toThrow()
    expect(joinDefectFamilies([])).toEqual([])
    const parts = partitionFamilies([], { cutoffAt: GOLDEN_CUTOFF_AT })
    expect(parts.T).toEqual([])
    expect(parts.C).toEqual([])
    expect(parts.O).toEqual([])
    const rows = byMetricId(buildRatioMetrics({ ...ratioContext, T: [], C: [], O: [] }))
    expect(rows['test-customer-defect-ratio'].status).toBe('withheld')
    expect(rows['observed-escape-share'].status).toBe('withheld')
    expect(rows['test-customer-defect-ratio'].value).toBeNull()
    expect(rows['observed-escape-share'].value).toBeNull()
  })
})

describe('canonical overlap and mixed scope', () => {
  it('canonical overlap members produce union five without mixed scope pooling', () => {
    const T = ['f1', 'f2', 'f3', 'f4']
    const C = ['f3', 'f4', 'f5']
    const O = ['f3', 'f4']
    const compatibleScope = { artifact: 'A', windowDays: 90, release: '25.12' }
    const compatible = byMetricId(buildRatioMetrics({
      ...ratioContext,
      T,
      C,
      O,
      tScope: compatibleScope,
      cScope: compatibleScope,
    }))
    expect(compatible['observed-escape-share'].denominator.ids).toEqual(['f1', 'f2', 'f3', 'f4', 'f5'])
    expect(compatible['observed-escape-share'].denominator.count).toBe(5)
    expect(compatible['observed-escape-share'].value).toBe(3 / 5)
    expect(compatible['known-before-release-escape-share'].value).toBe(2 / 3)
    expect(compatible['test-customer-defect-ratio'].value).toBe(4 / 3)
    expect(compatible['observed-escape-share'].status).toBe('computed')

    const mixed = byMetricId(buildRatioMetrics({
      ...ratioContext,
      T,
      C,
      O,
      tScope: { artifact: 'A', windowDays: 90, release: '25.12' },
      cScope: { artifact: 'B', windowDays: 30, release: '25.12' },
    }))
    for (const id of [
      'test-customer-defect-ratio',
      'observed-escape-share',
      'known-before-release-escape-share',
    ]) {
      expect(mixed[id].status).toBe('withheld')
      expect(mixed[id].reason).toBe('incompatible-population-scope')
      expect(mixed[id].value).toBeNull()
    }
    expect(mixed['observed-escape-share'].denominator.ids).toEqual(['f1', 'f2', 'f3', 'f4', 'f5'])
  })
})
