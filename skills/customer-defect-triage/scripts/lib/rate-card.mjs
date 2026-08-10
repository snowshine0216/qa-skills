import { deepFreeze, hasExactKeys } from './observation-schema.mjs'

export const OBSERVATION_RATE_CARD_SCHEMA_ID = 'customer-defect-triage/observation-rate-card/v1'

const TOKEN_CLASSES = Object.freeze(['inputTokens', 'cachedInputTokens', 'outputTokens', 'reasoningTokens'])
const CARD_KEYS = Object.freeze(['schemaVersion', 'version', 'provider', 'model', 'tokenSource', 'rates'])
const text = (value) => typeof value === 'string' && value.length > 0
const measured = (value) => Number.isSafeInteger(value) && value >= 0

const validCard = (card) => hasExactKeys(card, CARD_KEYS) && card.schemaVersion === OBSERVATION_RATE_CARD_SCHEMA_ID &&
  ['version', 'provider', 'model', 'tokenSource'].every((key) => text(card[key])) && hasExactKeys(card.rates, TOKEN_CLASSES) &&
  TOKEN_CLASSES.every((key) => typeof card.rates[key] === 'number' && Number.isFinite(card.rates[key]) && card.rates[key] >= 0)

const unavailable = (reason, rateCardVersion = null) => deepFreeze({ estimatedCostUsd: null, billedCostUsd: null, reason, rateCardVersion })

export const evaluateRateCard = ({ provider, model, tokenSource, tokens, rateCard } = {}) => {
  if (!validCard(rateCard)) return unavailable('INVALID_RATE_CARD')
  if (provider !== rateCard.provider || model !== rateCard.model) return unavailable('RATE_CARD_IDENTITY_MISMATCH', rateCard.version)
  if (tokenSource !== rateCard.tokenSource) return unavailable('RATE_CARD_TOKEN_SOURCE_MISMATCH', rateCard.version)
  if (!hasExactKeys(tokens, TOKEN_CLASSES) || !TOKEN_CLASSES.every((key) => measured(tokens[key]))) {
    return unavailable('UNMEASURABLE_TOKENS', rateCard.version)
  }
  const estimatedCostUsd = TOKEN_CLASSES.reduce((total, key) => total + tokens[key] * rateCard.rates[key], 0)
  return deepFreeze({ estimatedCostUsd, billedCostUsd: null, reason: null, rateCardVersion: rateCard.version })
}
