import { deepFreeze, hasExactKeys } from '../../observation-schema.mjs'

export const RATE_AUTHORITY_SCHEMA = 'customer-defect-triage/real-e2-rate-authority/v2'

const TOKEN_CLASSES = Object.freeze(['inputTokens', 'cachedInputTokens', 'outputTokens', 'reasoningTokens'])
const keys = Object.freeze(['schemaVersion', 'version', 'provider', 'model', 'tokenSource', 'unit', 'tokenSemantics', 'pricingStatus', 'pricingReason', 'currency', 'rates'])
const semantics = Object.freeze(['inputExcludesCached', 'outputExcludesReasoning'])
const text = (value) => typeof value === 'string' && value.length > 0
const validRates = (value) => value === null || hasExactKeys(value, TOKEN_CLASSES) && TOKEN_CLASSES.every((key) => Number.isFinite(value[key]) && value[key] >= 0)

export const validRateAuthority = (value) => Boolean(value) && hasExactKeys(value, keys) && value.schemaVersion === RATE_AUTHORITY_SCHEMA &&
  ['version', 'provider', 'model', 'tokenSource', 'pricingReason', 'currency'].every((key) => text(value[key])) && value.unit === 'per_1000000_tokens' &&
  hasExactKeys(value.tokenSemantics, semantics) && value.tokenSemantics.inputExcludesCached === true && value.tokenSemantics.outputExcludesReasoning === true &&
  ['available', 'unavailable'].includes(value.pricingStatus) && validRates(value.rates) &&
  (value.pricingStatus === 'available' ? value.rates !== null : value.rates === null)

export const unavailableRateAuthority = () => deepFreeze({
  schemaVersion: RATE_AUTHORITY_SCHEMA, version: 'rates-2026-08-unavailable', provider: 'codex', model: 'gpt-5.6-terra',
  tokenSource: 'provider_usage', unit: 'per_1000000_tokens', tokenSemantics: { inputExcludesCached: true, outputExcludesReasoning: true },
  pricingStatus: 'unavailable', pricingReason: 'PROVIDER_PRICING_UNAVAILABLE', currency: 'USD', rates: null,
})

export const unavailableCost = (authority) => {
  if (!validRateAuthority(authority) || authority.pricingStatus !== 'unavailable') throw new Error('REAL_E2_RATE_AUTHORITY_INVALID')
  return deepFreeze({ pricingStatus: 'unavailable', estimatedCostUsd: null, billedCostUsd: null, reason: authority.pricingReason })
}
