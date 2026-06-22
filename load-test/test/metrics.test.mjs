import { describe, test, expect } from 'vitest'
import { summarize, percentile } from '../src/metrics.mjs'

describe('percentile (nearest-rank)', () => {
  test('returns the nearest-rank value for a sorted-ascending dataset', () => {
    const data = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100]
    expect(percentile(data, 50)).toBe(50)
    expect(percentile(data, 90)).toBe(90)
    expect(percentile(data, 100)).toBe(100)
  })

  test('returns 0 for an empty dataset', () => {
    expect(percentile([], 99)).toBe(0)
  })

  test('does not mutate the caller array', () => {
    const data = [3, 1, 2]
    percentile(data, 50)
    expect(data).toEqual([3, 1, 2])
  })
})

describe('summarize', () => {
  const samples = [
    { ms: 10, status: 202, ok: true },
    { ms: 20, status: 202, ok: true },
    { ms: 30, status: 202, ok: true },
    { ms: 40, status: 500, ok: false },
  ]

  test('counts samples and computes rps from wall time', () => {
    const s = summarize(samples, 2000)
    expect(s.count).toBe(4)
    expect(s.wallMs).toBe(2000)
    expect(s.rps).toBeCloseTo(2, 5) // 4 requests / 2s
  })

  test('computes error rate from the ok flag', () => {
    const s = summarize(samples, 1000)
    expect(s.errorRate).toBeCloseTo(0.25, 5) // 1 of 4 not ok
  })

  test('buckets counts by status code', () => {
    const s = summarize(samples, 1000)
    expect(s.byStatus).toEqual({ 202: 3, 500: 1 })
  })

  test('computes latency min/mean/max and percentiles', () => {
    const s = summarize(samples, 1000)
    expect(s.latency.min).toBe(10)
    expect(s.latency.max).toBe(40)
    expect(s.latency.mean).toBeCloseTo(25, 5)
    expect(s.latency.p50).toBe(20)
  })

  test('handles a very large sample set without stack overflow', () => {
    const big = Array.from({ length: 200000 }, (_, i) => ({ ms: i % 1000, status: 202, ok: true }))
    expect(() => summarize(big, 1000)).not.toThrow()
    const s = summarize(big, 1000)
    expect(s.count).toBe(200000)
    expect(s.latency.min).toBe(0)
    expect(s.latency.max).toBe(999)
  })

  test('handles empty samples without throwing', () => {
    const s = summarize([], 1000)
    expect(s.count).toBe(0)
    expect(s.errorRate).toBe(0)
    expect(s.rps).toBe(0)
    expect(s.latency.p99).toBe(0)
    expect(s.byStatus).toEqual({})
  })
})
