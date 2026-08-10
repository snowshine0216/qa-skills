import { describe, expect, it } from 'vitest'
import { evaluateRateCard } from '../lib/rate-card.mjs'
import { RATE_CARD } from './observation-resume-fixtures.mjs'

describe('evaluateRateCard', () => {
  it('computes a class-aware estimate and never invents a billed cost', () => {
    const result = evaluateRateCard({ provider: 'codex', model: 'gpt-5.6-terra', tokenSource: 'provider_usage',
      tokens: { inputTokens: 100, cachedInputTokens: 20, outputTokens: 30, reasoningTokens: 10 }, rateCard: RATE_CARD })

    expect(result).toEqual({ estimatedCostUsd: 0.192, billedCostUsd: null, reason: null, rateCardVersion: 'rates-2026-08' })
    expect(Object.isFrozen(result)).toBe(true)
  })

  it.each([
    ['different provider', { provider: 'other' }, 'RATE_CARD_IDENTITY_MISMATCH'],
    ['different model', { model: 'other' }, 'RATE_CARD_IDENTITY_MISMATCH'],
    ['different source', { tokenSource: 'adapter_measurement' }, 'RATE_CARD_TOKEN_SOURCE_MISMATCH'],
    ['unmeasurable reasoning', { tokens: { inputTokens: 100, cachedInputTokens: 20, outputTokens: 30, reasoningTokens: null } }, 'UNMEASURABLE_TOKENS'],
    ['extra rate-card field', { rateCard: { ...RATE_CARD, unsafe: true } }, 'INVALID_RATE_CARD'],
  ])('returns a typed null estimate for %s', (_name, change, reason) => {
    const result = evaluateRateCard({ provider: 'codex', model: 'gpt-5.6-terra', tokenSource: 'provider_usage',
      tokens: { inputTokens: 100, cachedInputTokens: 20, outputTokens: 30, reasoningTokens: 10 }, rateCard: RATE_CARD, ...change })

    expect(result).toMatchObject({ estimatedCostUsd: null, billedCostUsd: null, reason })
  })
})
