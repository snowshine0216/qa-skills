// Versioned LLM rate authority — PURE.
//
// USD is computed only when a call's model key matches a row in this document
// AND its tokens were measured. Unknown models have no rate. There is no
// sonnet (or any other) default: that collapse is how a dashboard invents a
// billed total for a model nobody priced.
import { isUnmeasurable } from '../schema.mjs'

const RATE = (input, output, cache_read, cache_creation) => (
  Object.freeze({ input, output, cache_read, cache_creation })
)

export const LLM_RATE_AUTHORITY = Object.freeze({
  schema_version: 1,
  authority_id: 'qa-skills/llm-rates',
  as_of: '2026-08-26',
  currency: 'USD',
  unit: 'usd_per_million_tokens',
  models: Object.freeze({
    opus: RATE(15, 75, 1.5, 18.75),
    sonnet: RATE(3, 15, 0.3, 3.75),
    haiku: RATE(0.8, 4, 0.08, 1),
    'grok-4.5': RATE(3, 15, 0.75, 3.75),
    'grok-4.6': RATE(3, 15, 0.75, 3.75),
    'gpt-5.6-sol': RATE(1.25, 10, 0.125, 1.5625),
    // Kept on purpose (ADR 0038): no role pins terra any more, but receipts and
    // cost records written before #960 name it and must still price.
    'gpt-5.6-terra': RATE(2.5, 15, 0.25, 3.125),
  }),
})

// Explicit, tested aliases only. Prefix matching would bless `mystery-opus` as
// opus; an unknown slug must stay unmatched.
export const MODEL_ALIASES = Object.freeze({
  'claude-opus-4-7': 'opus',
  'claude-sonnet-4-6': 'sonnet',
  'claude-haiku-4-5': 'haiku',
})

const EXACT_SOURCES = new Set(['exact', 'reported'])

function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function finiteRateRow(row) {
  if (!isObject(row)) return false
  return ['input', 'output', 'cache_read', 'cache_creation'].every((key) => Number.isFinite(row[key]))
}

export function modelKeyOf(call) {
  const model = call?.model
  if (typeof model === 'string' && model.trim()) return model.trim()
  if (isObject(model) && model.measurable === true && typeof model.value === 'string' && model.value.trim()) {
    return model.value.trim()
  }
  return null
}

export function rateRowFor(modelKey, authority = LLM_RATE_AUTHORITY) {
  if (typeof modelKey !== 'string' || !modelKey) return null
  const models = isObject(authority?.models) ? authority.models : {}
  if (Object.hasOwn(models, modelKey) && finiteRateRow(models[modelKey])) return models[modelKey]
  const aliased = MODEL_ALIASES[modelKey]
  if (aliased && Object.hasOwn(models, aliased) && finiteRateRow(models[aliased])) return models[aliased]
  return null
}

function measuredTokens(call) {
  const tokens = call?.tokens
  if (!isObject(tokens) || isUnmeasurable(tokens) || tokens.measurable !== true || !isObject(tokens.value)) return null
  const value = tokens.value
  if (!Number.isFinite(value.input) || !Number.isFinite(value.output)) return null
  return {
    input: value.input,
    output: value.output,
    cache_read: Number.isFinite(value.cache_read) ? value.cache_read : 0,
    cache_creation: Number.isFinite(value.cache_creation) ? value.cache_creation : 0,
  }
}

function costStatusOf(tokenSource) {
  return EXACT_SOURCES.has(tokenSource) ? 'exact' : 'estimated'
}

export function costUsdForCall(call, authority = LLM_RATE_AUTHORITY) {
  const tokens = measuredTokens(call)
  if (!tokens) {
    return { usd: null, status: 'unavailable', reason: call?.tokens?.reason ?? 'tokens unmeasured' }
  }
  const key = modelKeyOf(call)
  const rates = rateRowFor(key, authority)
  if (!rates) {
    return {
      usd: null,
      status: 'unavailable',
      reason: key ? `no rate for model ${key}` : 'no matching model on the rate authority',
    }
  }
  const usd = (
    tokens.input * rates.input
    + tokens.output * rates.output
    + tokens.cache_read * rates.cache_read
    + tokens.cache_creation * rates.cache_creation
  ) / 1_000_000
  return { usd, status: costStatusOf(call?.token_source), reason: null, model: key }
}
