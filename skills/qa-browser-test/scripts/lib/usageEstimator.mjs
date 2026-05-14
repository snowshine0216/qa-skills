// Pure functions for approximate token/USD estimation.
// Token estimate: Anthropic's published rule-of-thumb ≈ 4 chars / token (English).
// USD rate: published per-million-token rates per model family.

export const MODEL_RATES = Object.freeze({
  'claude-opus-4':   { inputUsdPerMTok: 15.0, outputUsdPerMTok: 75.0 },
  'claude-sonnet-4': { inputUsdPerMTok:  3.0, outputUsdPerMTok: 15.0 },
  'claude-haiku-4':  { inputUsdPerMTok:  1.0, outputUsdPerMTok:  5.0 },
})

const FALLBACK_KEY = 'claude-opus-4'

export function estimateTokensFromText(text) {
  if (typeof text !== 'string' || text.length === 0) return 0
  return Math.ceil(text.length / 4)
}

function pickRate(model) {
  if (typeof model === 'string') {
    for (const key of Object.keys(MODEL_RATES)) {
      if (model.startsWith(key)) return { rate: MODEL_RATES[key], source: 'model_table' }
    }
  }
  return { rate: MODEL_RATES[FALLBACK_KEY], source: 'fallback_opus' }
}

export function estimateUsdCost({ inputTokens, outputTokens, model }) {
  const { rate, source } = pickRate(model)
  const usd = (inputTokens * rate.inputUsdPerMTok + outputTokens * rate.outputUsdPerMTok) / 1_000_000
  return { usd, rate_source: source }
}
