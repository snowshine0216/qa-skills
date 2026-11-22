import { describe, it, expect } from 'vitest'
import { LLM_RATE_AUTHORITY } from '../../metrics/rateAuthority.mjs'
import { costRow } from '../usageCost.mjs'

const entry = (model, t) => ({
  ts: '2026-11-22T00:00:00.000Z',
  model,
  input: t.input,
  output: t.output,
  cacheRead: t.cacheRead,
  cacheCreation: (t.c5m ?? 0) + (t.c1h ?? 0),
  cacheCreation5m: t.c5m ?? 0,
  cacheCreation1h: t.c1h ?? 0,
})

// Token counts and totals from Claude Code's reported cost (exact to the cent).
describe('costRow prices 5-minute and 1-hour cache writes at their own rates', () => {
  it('reproduces a reported claude-opus-5-5 cost', () => {
    const e = entry('claude-opus-5-5', { input: 2621, output: 74156, cacheRead: 13229835, c5m: 175967, c1h: 366595 })
    const row = costRow([e], LLM_RATE_AUTHORITY)
    expect(row.usd).toBeCloseTo(7.952166, 4)
    expect(row.byModel['claude-opus-5-5'].usd).toBeCloseTo(7.952166, 4)
  })

  it('reproduces a reported claude-sonnet-5-5 cost', () => {
    const e = entry('claude-sonnet-5-5', { input: 160, output: 57048, cacheRead: 1734480, c5m: 583970 })
    expect(costRow([e], LLM_RATE_AUTHORITY).usd).toBeCloseTo(2.204173, 4)
  })

  it('sums priced entries of one model and keeps the four-key token totals', () => {
    const a = entry('claude-opus-5-5', { input: 1, output: 0, cacheRead: 0, c1h: 1_000_000 })
    const b = entry('claude-opus-5-5', { input: 0, output: 0, cacheRead: 0, c5m: 1_000_000 })
    const row = costRow([a, b], LLM_RATE_AUTHORITY)
    expect(row.usd).toBeCloseTo(13.000004, 9)
    expect(row.tokens).toEqual({ input: 1, output: 0, cacheRead: 0, cacheCreation: 2_000_000 })
  })

  it('counts all cache writes as 5-minute when an entry carries no split', () => {
    const legacy = { ts: 't', model: 'claude-opus-5-5', input: 0, output: 0, cacheRead: 0, cacheCreation: 1_000_000 }
    expect(costRow([legacy], LLM_RATE_AUTHORITY).usd).toBeCloseTo(5, 9)
  })

  it('prices 1-hour writes at cache_creation on rows without a 1-hour column', () => {
    const e = entry('claude-haiku-4-5', { input: 0, output: 0, cacheRead: 0, c1h: 1_000_000 })
    expect(costRow([e], LLM_RATE_AUTHORITY).usd).toBeCloseTo(1, 9)
  })

  it('leaves an unknown model unpriced', () => {
    const e = entry('mystery-model', { input: 1, output: 1, cacheRead: 0 })
    expect(costRow([e], LLM_RATE_AUTHORITY).usd).toBeNull()
  })
})

describe('costRow family fallback is for pre-5 Claude ids only', () => {
  const priced = (model) => costRow([entry(model, { input: 1_000_000, output: 0, cacheRead: 0 })], LLM_RATE_AUTHORITY).byModel[model].usd

  it.each(['claude-opus-4-1-20250805', 'claude-3-5-sonnet-20241022', 'claude-opus-4'])('%s falls back to its family row', (model) => {
    expect(priced(model)).not.toBeNull()
  })

  it.each(['claude-opus-5-6', 'claude-haiku-5', 'claude-sonnet-6-0', 'claude-opus', 'claude-5-opus'])('%s without its own row stays unpriced', (model) => {
    expect(priced(model)).toBeNull()
  })
})
