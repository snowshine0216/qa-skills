import { describe, expect, it } from 'vitest'
import { evaluateRateCard } from '../lib/rate-card.mjs'
import { RATE_CARD } from './observation-resume-fixtures.mjs'

describe('evaluateRateCard', () => {
  it('computes a class-aware estimate and never invents a billed cost', () => {
    const result = evaluateRateCard({ provider: 'codex', model: 'gpt-5.6-terra', tokenSource: 'provider_usage',
      expectedRateCardVersion: RATE_CARD.version, rateUnit: RATE_CARD.unit, tokenSemantics: RATE_CARD.semantics,
      tokens: { inputTokens: 100, cachedInputTokens: 20, outputTokens: 30, reasoningTokens: 10 }, rateCard: RATE_CARD })

    expect(result).toEqual({ estimatedCostUsd: 0.000192, billedCostUsd: null, reason: null, rateCardVersion: 'rates-2026-08' })
    expect(Object.isFrozen(result)).toBe(true)
  })

  it('uses the receipt-declared per-million card and exclusive class semantics', () => {
    const rateCard = {
      ...RATE_CARD, unit: 'per_1000000_tokens', semantics: { inputExcludesCached: true, outputExcludesReasoning: true },
      rates: { inputTokens: 1, cachedInputTokens: 0.1, outputTokens: 2, reasoningTokens: 3 },
    }
    const result = evaluateRateCard({ provider: 'codex', model: 'gpt-5.6-terra', tokenSource: 'provider_usage',
      expectedRateCardVersion: 'rates-2026-08', rateUnit: 'per_1000000_tokens',
      tokenSemantics: { inputExcludesCached: true, outputExcludesReasoning: true },
      tokens: { inputTokens: 100, cachedInputTokens: 20, outputTokens: 30, reasoningTokens: 10 }, rateCard })

    expect(result).toMatchObject({ estimatedCostUsd: 0.000192, billedCostUsd: null, reason: null })
  })

  it.each([
    ['different provider', { provider: 'other' }, 'RATE_CARD_IDENTITY_MISMATCH'],
    ['different model', { model: 'other' }, 'RATE_CARD_IDENTITY_MISMATCH'],
    ['different declared version', { expectedRateCardVersion: 'other-rates' }, 'RATE_CARD_VERSION_MISMATCH'],
    ['different declared unit', { rateUnit: 'per_1000_tokens' }, 'RATE_CARD_UNIT_MISMATCH'],
    ['non-exclusive class semantics', { tokenSemantics: { inputExcludesCached: false, outputExcludesReasoning: true } }, 'RATE_CARD_SEMANTICS_MISMATCH'],
    ['different source', { tokenSource: 'adapter_measurement' }, 'RATE_CARD_TOKEN_SOURCE_MISMATCH'],
    ['unmeasurable reasoning', { tokens: { inputTokens: 100, cachedInputTokens: 20, outputTokens: 30, reasoningTokens: null } }, 'UNMEASURABLE_TOKENS'],
    ['extra rate-card field', { rateCard: { ...RATE_CARD, unsafe: true } }, 'INVALID_RATE_CARD'],
  ])('returns a typed null estimate for %s', (_name, change, reason) => {
    const result = evaluateRateCard({ provider: 'codex', model: 'gpt-5.6-terra', tokenSource: 'provider_usage',
      expectedRateCardVersion: RATE_CARD.version, rateUnit: RATE_CARD.unit, tokenSemantics: RATE_CARD.semantics,
      tokens: { inputTokens: 100, cachedInputTokens: 20, outputTokens: 30, reasoningTokens: 10 }, rateCard: RATE_CARD, ...change })

    expect(result).toMatchObject({ estimatedCostUsd: null, billedCostUsd: null, reason })
  })
})
