import { describe, expect, it } from 'vitest'
import { partitionSnapshot } from '../lib/snapshotFilter.mjs'

const context = {
  as_of: '2026-08-03T00:00:00.000Z', knowledge_snapshot_id: 'knowledge-1',
  feature_id: 'BCIN-1', excluded_keys: ['BCFR-9'], required_facets: { product_objects: ['report'] },
}
const row = (artifact_id, change = {}) => ({
  artifact_id, status: 'approved', available_at: '2026-08-01T00:00:00.000Z',
  knowledge_snapshot_id: 'knowledge-1', feature_keys: [], lineage_keys: [],
  facets: { product_objects: ['report'] }, projection_valid: true, applies: true,
  ...change,
})

describe('partitionSnapshot', () => {
  it('labels every eligibility rejection before ranking', () => {
    const result = partitionSnapshot([
      row('ok'),
      row('draft', { status: 'candidate' }),
      row('future', { available_at: '2026-08-04T00:00:00.000Z' }),
      row('snapshot', { knowledge_snapshot_id: 'knowledge-2' }),
      row('same', { lineage_keys: ['BCIN-1'] }),
      row('excluded', { feature_keys: ['BCFR-9'] }),
      row('facet', { facets: { product_objects: ['dashboard'] } }),
      row('projection', { projection_valid: false }),
      row('applicability', { applies: false }),
    ], context)
    expect(result.eligible.map(({ artifact_id }) => artifact_id)).toEqual(['ok'])
    expect(Object.fromEntries(result.rejected.map(({ artifact_id, reason }) => [artifact_id, reason]))).toEqual({
      draft: 'status_ineligible', future: 'available_after_cutoff', snapshot: 'snapshot_mismatch',
      same: 'same_feature_lineage', excluded: 'excluded_key_lineage', facet: 'facet_mismatch',
      projection: 'invalid_projection', applicability: 'applicability_false',
    })
  })

  it('makes each guard independently mutation-testable', () => {
    const guarded = row('future', { available_at: '2026-08-04T00:00:00.000Z' })
    expect(partitionSnapshot([guarded], context).eligible).toHaveLength(0)
    expect(partitionSnapshot([guarded], context, { disabled: ['temporal'] }).eligible).toHaveLength(1)
  })
})
