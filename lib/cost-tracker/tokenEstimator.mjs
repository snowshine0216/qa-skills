// Pure: rough token estimation for markdown files when ## Usage blocks are
// missing. Heuristic ≈ 4 chars per token; tag callers as 'estimated' so the
// report is honest about precision.

export function estimateTokensFromText(text, { role = 'output' } = {}) {
  const chars = typeof text === 'string' ? text.length : 0
  const est = Math.max(0, Math.round(chars / 4))
  return role === 'input'
    ? { input: est, output: 0, cache_read: 0, cache_creation: 0 }
    : { input: 0, output: est, cache_read: 0, cache_creation: 0 }
}
