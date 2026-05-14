import { describe, it, expect } from 'vitest'
import { estimateTokensFromText, estimateUsdCost, MODEL_RATES } from '../lib/usageEstimator.mjs'

describe('estimateTokensFromText', () => {
  it('returns 0 for empty / null / undefined input', () => {
    expect(estimateTokensFromText('')).toBe(0)
    expect(estimateTokensFromText(null)).toBe(0)
    expect(estimateTokensFromText(undefined)).toBe(0)
  })

  it('returns ceil(length / 4)', () => {
    expect(estimateTokensFromText('a')).toBe(1)
    expect(estimateTokensFromText('abcd')).toBe(1)
    expect(estimateTokensFromText('abcde')).toBe(2)
    expect(estimateTokensFromText('x'.repeat(4000))).toBe(1000)
  })
})

describe('MODEL_RATES table', () => {
  it('lists opus, sonnet, haiku rates per million tokens', () => {
    expect(MODEL_RATES['claude-opus-4']).toBeDefined()
    expect(MODEL_RATES['claude-sonnet-4']).toBeDefined()
    expect(MODEL_RATES['claude-haiku-4']).toBeDefined()
  })

  it('opus rates are higher than sonnet rates', () => {
    expect(MODEL_RATES['claude-opus-4'].inputUsdPerMTok)
      .toBeGreaterThan(MODEL_RATES['claude-sonnet-4'].inputUsdPerMTok)
    expect(MODEL_RATES['claude-opus-4'].outputUsdPerMTok)
      .toBeGreaterThan(MODEL_RATES['claude-sonnet-4'].outputUsdPerMTok)
  })
})

describe('estimateUsdCost', () => {
  it('computes USD via per-million rate table', () => {
    const result = estimateUsdCost({
      inputTokens: 1_000_000,
      outputTokens: 100_000,
      model: 'claude-sonnet-4-6',
    })
    const rate = MODEL_RATES['claude-sonnet-4']
    const expected = rate.inputUsdPerMTok + (rate.outputUsdPerMTok * 0.1)
    expect(result.usd).toBeCloseTo(expected, 6)
    expect(result.rate_source).toBe('model_table')
  })

  it('falls back to opus rates for unknown models and flags rate_source', () => {
    const result = estimateUsdCost({
      inputTokens: 1_000_000,
      outputTokens: 0,
      model: 'unknown-future-model',
    })
    expect(result.usd).toBeCloseTo(MODEL_RATES['claude-opus-4'].inputUsdPerMTok, 6)
    expect(result.rate_source).toBe('fallback_opus')
  })

  it('matches model id prefix (claude-opus-4-7[1m] → opus rates)', () => {
    const result = estimateUsdCost({
      inputTokens: 1_000_000,
      outputTokens: 0,
      model: 'claude-opus-4-7[1m]',
    })
    expect(result.rate_source).toBe('model_table')
    expect(result.usd).toBeCloseTo(MODEL_RATES['claude-opus-4'].inputUsdPerMTok, 6)
  })

  it('returns 0 USD when both token counts are 0', () => {
    expect(estimateUsdCost({ inputTokens: 0, outputTokens: 0, model: 'claude-opus-4-7' }).usd).toBe(0)
  })
})
