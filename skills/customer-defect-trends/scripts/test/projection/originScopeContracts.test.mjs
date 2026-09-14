import { describe, expect, it } from 'vitest'
import { projectCustomerOrigins } from '../../lib/projection/origins.mjs'

describe('origin scope receipt projection contract', () => {
  it('does not evaluate an observed cohort under a mismatched present receipt', () => {
    const projection = projectCustomerOrigins({
      records: [{ key: 'BCIN-1', reportBuild: 'MicroStrategy ONE December 2025' }],
      scope: { kind: 'report-build', reportBuild: '25.12' },
      context: { snapshotId: 'snap-origin-scope', reviewRevision: 4, lineageRevision: 'lineage' },
      population: { snapshotId: 'snap-origin-scope', activeKeys: ['BCIN-1'], digest: 'population-digest' },
      refreshManifest: {
        snapshotId: 'snap-origin-scope', digest: 'manifest', refreshStatus: 'published',
        assessmentIntegrated: true, assessmentStatus: 'complete', fullRefreshComplete: true,
      },
      searchReceipt: { complete: true, itemCount: 1 },
      originScope: {
        schemaVersion: 'wrong', snapshotId: 'foreign', complete: true,
        reportBuilds: ['25.12'], populationDigest: 'wrong',
      },
    })
    expect(projection.scope).toMatchObject({
      evaluationStatus: 'unknown', evaluationReason: 'origin-scope-invalid',
    })
    expect(projection.counts.population).toBeNull()
    expect(projection.buckets.every((bucket) => bucket.count == null)).toBe(true)
  })
})
