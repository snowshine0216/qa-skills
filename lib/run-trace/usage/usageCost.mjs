// Token sums and USD for usage entries from assistantUsage.mjs — PURE.
//
// Unknown is never 0: a model with no rate row gets usd null, and any null model
// nulls the row's usd while its tokens still count.
import { rateRowFor } from '../metrics/rateAuthority.mjs'

// Family fallback is limited to Claude ids, so `mystery-opus` stays unpriced.
const CLAUDE_FAMILY = /^claude-(?:.*-)?(opus|sonnet|haiku)(?:-|$)/
const TOKEN_KEYS = ['input', 'output', 'cacheRead', 'cacheCreation']

export const zeroTokens = () => ({ input: 0, output: 0, cacheRead: 0, cacheCreation: 0 })
export const addTokens = (a, b) => Object.fromEntries(TOKEN_KEYS.map((k) => [k, a[k] + b[k]]))

function rateFor(model, rates) {
  const exact = rateRowFor(model, rates)
  if (exact) return exact
  const family = typeof model === 'string' ? CLAUDE_FAMILY.exec(model)?.[1] : null
  return family ? rateRowFor(family, rates) : null
}

function usdOf(tokens, rate) {
  if (!rate) return null
  const sum = tokens.input * rate.input + tokens.output * rate.output
    + tokens.cacheRead * rate.cache_read + tokens.cacheCreation * rate.cache_creation
  return sum / 1_000_000
}

function groupByModel(entries) {
  return entries.reduce((acc, e) => ({
    ...acc,
    [e.model]: addTokens(acc[e.model] ?? zeroTokens(), e),
  }), {})
}

// entries -> { tokens, byModel: { [model]: { tokens, usd } }, usd }
export function costRow(entries, rates) {
  const byModel = Object.fromEntries(Object.entries(groupByModel(entries)).map(([model, tokens]) => (
    [model, { tokens, usd: usdOf(tokens, rateFor(model, rates)) }]
  )))
  const models = Object.values(byModel)
  const tokens = models.reduce((sum, m) => addTokens(sum, m.tokens), zeroTokens())
  const usd = models.some((m) => m.usd === null) ? null : models.reduce((sum, m) => sum + m.usd, 0)
  return { tokens, byModel, usd }
}
