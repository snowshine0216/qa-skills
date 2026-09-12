import { describe, expect, it } from 'vitest'
import { buildMetricReconciliation } from '../../lib/analytics/reconciliation.mjs'

describe('buildMetricReconciliation', () => {
  it('creates a deterministic release-local report that distinguishes captured PR sums from delivered delta', () => {
    const report = buildMetricReconciliation({
      release: '25.12',
      metrics: [
        { metricId: 'delivered-code-churn', status: 'computed', value: 15, unit: 'loc', reason: null, numerator: { ids: ['build-25.12'] }, denominator: { ids: ['build-24.11'] } },
        { metricId: 'development-activity-churn', status: 'withheld', value: null, unit: 'loc', reason: 'missing-development-evidence', numerator: { ids: [] }, denominator: null },
      ],
      prEvidence: [{ pr: { owner: 'mstr-kiai', repo: 'web-dossier', number: 20507 }, capture: { status: 'captured', additions: 12, deletions: 3 } }],
    })
    expect(report).toEqual({
      schemaVersion: 'customer-defect-trends-metric-reconciliation/v1',
      release: '25.12',
      capturedPrChurn: { additions: 12, deletions: 3, churn: 15, receiptCount: 1 },
      receipts: [{ pr: 'mstr-kiai/web-dossier#20507', captureStatus: 'captured', revisionStatus: 'unknown', completenessStatus: 'unknown', role: 'unknown', predecessorStatus: 'unknown' }],
      metrics: [
        { metricId: 'delivered-code-churn', status: 'computed', value: 15, unit: 'loc', reason: null, measurementKind: null, numeratorIds: ['build-25.12'], denominatorIds: ['build-24.11'] },
        { metricId: 'development-activity-churn', status: 'withheld', value: null, unit: 'loc', reason: 'missing-development-evidence', measurementKind: null, numeratorIds: [], denominatorIds: [] },
      ],
    })
  })
})
