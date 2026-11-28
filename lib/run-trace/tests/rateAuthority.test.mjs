import { describe, it, expect } from 'vitest'
import { cacheWrite1hRate, LLM_RATE_AUTHORITY, rateRowFor } from '../metrics/rateAuthority.mjs'

// Per 1M tokens, Anthropic pricing as of 2026-11; checked against Claude Code's own
// reported costs (cost-state modelUsage and `claude -p` total_cost_usd).
const ROWS = {
  'gpt-6.1-sol': { input: 2, output: 10, cache_read: 0.1, cache_creation: 2.5 },
  'gpt-6.2-sol': { input: 2, output: 10, cache_read: 0.1, cache_creation: 2.5 },
  'claude-opus-5-5': { input: 4, output: 20, cache_read: 0.2, cache_creation: 5, cache_creation_1h: 8 },
  'claude-sonnet-5-5': { input: 2, output: 10, cache_read: 0.1, cache_creation: 2.5, cache_creation_1h: 4 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cache_read: 0.01, cache_creation: 0.125, cache_creation_1h: 0.2 },
  'claude-fable-5-2': { input: 8, output: 40, cache_read: 0.2, cache_creation: 10, cache_creation_1h: 16 },
}

describe('LLM_RATE_AUTHORITY 2026-11 rows', () => {
  it('is dated 2026-11-22', () => {
    expect(LLM_RATE_AUTHORITY.as_of).toBe('2026-11-22')
  })

  it.each(Object.entries(ROWS))('prices %s with its own explicit row', (model, row) => {
    expect(LLM_RATE_AUTHORITY.models[model]).toEqual(row)
    expect(rateRowFor(model)).toEqual(row)
    expect(Object.isFrozen(LLM_RATE_AUTHORITY.models[model])).toBe(true)
  })

  it('keeps the existing rows and aliases', () => {
    expect(rateRowFor('opus')).toMatchObject({ input: 15, output: 75, cache_read: 1.5, cache_creation: 18.75 })
    expect(rateRowFor('claude-opus-4-7')).toBe(LLM_RATE_AUTHORITY.models.opus)
    expect(rateRowFor('gpt-5.6-sol')).toMatchObject({ input: 1.25, output: 10 })
  })

  it('leaves unknown ids unpriced', () => {
    expect(rateRowFor('claude-opus-9-9')).toBeNull()
    expect(rateRowFor('mystery-opus')).toBeNull()
  })
})

describe('cacheWrite1hRate', () => {
  it('uses the 1-hour column when the row has one', () => {
    expect(cacheWrite1hRate(rateRowFor('claude-opus-5-5'))).toBe(8)
  })

  it('falls back to the cache_creation rate when the row has no 1-hour column', () => {
    expect(cacheWrite1hRate(rateRowFor('sonnet'))).toBe(3.75)
  })
})
