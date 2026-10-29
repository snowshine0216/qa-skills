import { describe, expect, it } from 'vitest'
import { computeRetrievalMetrics } from '../lib/retrievalMetrics.mjs'

describe('computeRetrievalMetrics', () => {
  it('reports recall, precision, ndcg, ranks, and negative hits', () => {
    const result = computeRetrievalMetrics(['a', 'bad', 'b'], ['a', 'b'], ['bad'], 3)
    expect(result).toMatchObject({ recall: 1, negative_hits: ['bad'], ranks: { a: 1, b: 3 } })
    expect(result.precision).toBeCloseTo(2 / 3)
    expect(result.ndcg).toBeGreaterThan(0.9)
  })

  it('treats an expected-empty selection as a perfect result', () => {
    expect(computeRetrievalMetrics([], [], ['bad'], 5)).toMatchObject({ recall: 1, precision: 1, ndcg: 1 })
  })
})
