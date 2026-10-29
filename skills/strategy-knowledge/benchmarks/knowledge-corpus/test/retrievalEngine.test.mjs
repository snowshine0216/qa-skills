import { describe, expect, it } from 'vitest'
import { runRetrievalCase } from '../lib/retrievalEngine.mjs'

const record = {
  case_id: 'P0-test', feature_id: 'BCIN-1', query: 'snapshot subscription',
  as_of: '2026-08-03T00:00:00.000Z', source_snapshot_id: 'source-1', knowledge_snapshot_id: 'knowledge-1',
  positives: ['good'], negatives: ['future'], limit: 5, gates: { recall: 1, precision: 1, ndcg: 1 },
  fixtures: [
    { artifact_id: 'good', label: 'positive', search_text: 'snapshot subscription' },
    { artifact_id: 'future', label: 'negative', search_text: 'snapshot subscription', available_at: '2026-08-04T00:00:00.000Z' },
  ],
}

describe('runRetrievalCase', () => {
  it('returns metrics and explainable eligibility traces', () => {
    const result = runRetrievalCase(record)
    expect(result).toMatchObject({ passed: true, selected: ['good'], metrics: { recall: 1, precision: 1, ndcg: 1 } })
    expect(result.trace.rejected).toEqual([expect.objectContaining({ artifact_id: 'future', reason: 'available_after_cutoff' })])
  })

  it('fails for the expected reason when a leak guard is disabled', () => {
    const result = runRetrievalCase(record, { disabled: ['temporal'] })
    expect(result.passed).toBe(false)
    expect(result.failures).toContain('negative_hits:future')
  })
})
