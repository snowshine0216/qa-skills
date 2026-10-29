import { describe, expect, it } from 'vitest'
import { validateRetrievalCase } from '../lib/caseLoader.mjs'

const valid = {
  case_id: 'P0-one', query: 'snapshot subscription', as_of: '2026-08-03T00:00:00.000Z',
  source_snapshot_id: 'source-1', knowledge_snapshot_id: 'knowledge-1',
  positives: ['knowledge:one'], negatives: ['knowledge:bad'], limit: 5,
}

describe('validateRetrievalCase', () => {
  it('accepts a fully pinned labeled case', () => expect(validateRetrievalCase(valid)).toEqual([]))

  it.each([
    ['positive label', { positives: [] }, 'missing_positive_label'],
    ['negative label', { negatives: [] }, 'missing_negative_label'],
    ['cutoff', { as_of: '' }, 'missing_as_of'],
    ['source snapshot', { source_snapshot_id: '' }, 'missing_source_snapshot'],
    ['knowledge snapshot', { knowledge_snapshot_id: '' }, 'missing_knowledge_snapshot'],
  ])('rejects a case missing %s', (_label, change, error) => {
    expect(validateRetrievalCase({ ...valid, ...change })).toContain(error)
  })
})
