export const UNAVAILABLE = 'unavailable'

export function unavailableCacheAndTools() {
  return {
    cache_read_tokens: 0,
    cache_creation_tokens: 0,
    tool_uses: 0,
    cache_tokens_source: UNAVAILABLE,
    tool_uses_source: UNAVAILABLE,
  }
}
