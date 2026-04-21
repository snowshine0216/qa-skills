import { describe, it, expect } from 'vitest'
import { estimateCostUsd, PRICING } from '../cost.mjs'

describe('estimateCostUsd', () => {
  it('returns 0 for null tokens', () => {
    expect(estimateCostUsd(null, 'claude-sonnet-4-6')).toBe(0)
  })

  it('returns 0 for empty tokens object', () => {
    expect(estimateCostUsd({}, 'claude-sonnet-4-6')).toBe(0)
  })

  it('computes cost from input tokens (sonnet: $3/M)', () => {
    const tokens = { input: 1_000_000, output: 0, cache_read: 0, cache_creation: 0 }
    expect(estimateCostUsd(tokens, 'claude-sonnet-4-6')).toBeCloseTo(3.00, 4)
  })

  it('computes cost from output tokens (sonnet: $15/M)', () => {
    const tokens = { input: 0, output: 1_000_000, cache_read: 0, cache_creation: 0 }
    expect(estimateCostUsd(tokens, 'claude-sonnet-4-6')).toBeCloseTo(15.00, 4)
  })

  it('computes cost from cache_read tokens (sonnet: $0.30/M)', () => {
    const tokens = { input: 0, output: 0, cache_read: 1_000_000, cache_creation: 0 }
    expect(estimateCostUsd(tokens, 'claude-sonnet-4-6')).toBeCloseTo(0.30, 4)
  })

  it('sums all token types', () => {
    const tokens = { input: 100_000, output: 10_000, cache_read: 50_000, cache_creation: 5_000 }
    const expected =
      (100_000 * 3 + 10_000 * 15 + 50_000 * 0.30 + 5_000 * 3.75) / 1_000_000
    expect(estimateCostUsd(tokens, 'claude-sonnet-4-6')).toBeCloseTo(expected, 6)
  })

  it('falls back to sonnet pricing for unknown model', () => {
    const tokens = { input: 1_000_000, output: 0 }
    const sonnetCost = estimateCostUsd(tokens, 'claude-sonnet-4-6')
    const unknownCost = estimateCostUsd(tokens, 'unknown-model')
    expect(unknownCost).toBeCloseTo(sonnetCost, 6)
  })

  it('uses opus pricing when model is claude-opus-4-7', () => {
    const tokens = { input: 1_000_000, output: 0 }
    const opusCost = estimateCostUsd(tokens, 'claude-opus-4-7')
    const sonnetCost = estimateCostUsd(tokens, 'claude-sonnet-4-6')
    expect(opusCost).toBeGreaterThan(sonnetCost)
  })

  it('PRICING table has all required model keys', () => {
    expect(PRICING).toHaveProperty('claude-opus-4-7')
    expect(PRICING).toHaveProperty('claude-sonnet-4-6')
    expect(PRICING).toHaveProperty('claude-haiku-4-5')
  })
})
