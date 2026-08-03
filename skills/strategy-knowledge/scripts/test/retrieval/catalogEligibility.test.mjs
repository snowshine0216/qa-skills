import { describe, expect, it } from 'vitest'
import { partitionCatalogEntries } from '../../lib/retrieval/catalogEligibility.mjs'

const context = {
  productionOnly: true,
  asOf: '2026-08-03T00:00:00.000Z',
  sourceSnapshotId: 'source-1',
  knowledgeSnapshotId: 'knowledge-1',
  featureId: 'BCIN-1',
  excludeFeatureKeys: ['BCFR-9'],
  facets: { product_objects: ['document'] },
}
const entry = (slug, change = {}) => ({
  slug, status: 'approved', available_at: '2026-08-01T00:00:00.000Z',
  source_snapshot_id: 'source-1', knowledge_snapshot_id: 'knowledge-1',
  feature_keys: [], lineage_keys: [], facets: { product_objects: ['document'] },
  ...change,
})

describe('partitionCatalogEntries', () => {
  it('rejects ineligible catalog rows with stable pre-ranking reasons', () => {
    const result = partitionCatalogEntries([
      entry('ok'),
      entry('status', { status: 'candidate' }),
      entry('future', { available_at: '2026-08-04T00:00:00.000Z' }),
      entry('source-snapshot', { source_snapshot_id: 'source-2' }),
      entry('knowledge-snapshot', { knowledge_snapshot_id: 'knowledge-2' }),
      entry('same', { lineage_keys: ['BCIN-1'] }),
      entry('excluded', { feature_keys: ['BCFR-9'] }),
      entry('facet', { facets: { product_objects: ['dashboard'] } }),
    ], context)
    expect(result.eligible.map(({ slug }) => slug)).toEqual(['ok'])
    expect(Object.fromEntries(result.rejected.map(({ entry: row, reason }) => [row.slug, reason]))).toEqual({
      status: 'status_ineligible', future: 'available_after_cutoff', 'source-snapshot': 'source_snapshot_mismatch',
      'knowledge-snapshot': 'knowledge_snapshot_mismatch', same: 'same_feature_lineage', excluded: 'excluded_key_lineage', facet: 'facet_mismatch',
    })
  })
})
