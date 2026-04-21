// Anthropic published pricing (USD per million tokens, as of 2025)
export const PRICING = {
  'claude-opus-4-7':   { input: 15,   output: 75,  cache_read: 1.50,  cache_creation: 18.75 },
  'claude-sonnet-4-6': { input:  3,   output: 15,  cache_read: 0.30,  cache_creation:  3.75 },
  'claude-haiku-4-5':  { input:  0.8, output:  4,  cache_read: 0.08,  cache_creation:  1.00 },
}

const DEFAULT_PRICING = PRICING['claude-sonnet-4-6']

export function estimateCostUsd(tokens, modelId) {
  if (!tokens) return 0
  const price = PRICING[modelId] ?? DEFAULT_PRICING
  const input         = tokens.input          || 0
  const output        = tokens.output         || 0
  const cache_read    = tokens.cache_read     || 0
  const cache_creation = tokens.cache_creation || 0
  return (
    input          * price.input          +
    output         * price.output         +
    cache_read     * price.cache_read     +
    cache_creation * price.cache_creation
  ) / 1_000_000
}
