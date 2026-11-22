import { describe, expect, it } from 'vitest'
import { pickReading } from '../../../lib/readers/usage/pickReading.mjs'
import { pickReading as reExported } from '../../../lib/readers/usage/cache.mjs'

const SID = 'bbbb-2222'
const reading = (status, over = {}) => ({
  runtime: 'claude', sessionId: SID, status, costUsd: status === 'reported' ? 1 : null,
  costSkipReason: { reported: null, 'tokens-only': 'UNKNOWN_MODEL_COST', 'not-covered': 'NO_USAGE' }[status], readAt: 'T1', ...over,
})
const NOT_MONOTONIC = reading('not-covered', { costSkipReason: 'COST_NOT_MONOTONIC' })

describe('pickReading', () => {
  it('falls back to whichever side exists', () => {
    const r = reading('reported')
    expect(pickReading(r, null)).toBe(r)
    expect(pickReading(null, r)).toBe(r)
    expect(pickReading(null, null)).toBe(null)
  })

  it.each([
    ['reported', 'reported', 'fresh'], ['tokens-only', 'reported', 'fresh'], ['not-covered', 'reported', 'fresh'],
    ['not-covered', 'tokens-only', 'fresh'], ['tokens-only', 'tokens-only', 'fresh'], ['not-covered', 'not-covered', 'fresh'],
    ['reported', 'tokens-only', 'cached'], ['reported', 'not-covered', 'cached'], ['tokens-only', 'not-covered', 'cached'],
  ])('cached %s vs fresh %s → %s', (c, f, winner) => {
    const cached = reading(c)
    const fresh = reading(f, { readAt: 'T2' })
    expect(pickReading(cached, fresh)).toBe(winner === 'fresh' ? fresh : cached)
  })

  it('lets a fresh COST_NOT_MONOTONIC replace a cached reported reading', () => {
    expect(pickReading(reading('reported'), NOT_MONOTONIC)).toBe(NOT_MONOTONIC)
  })

  it('ranks TOKENS_NOT_MONOTONIC like COST_NOT_MONOTONIC', () => {
    const tokensNotMonotonic = reading('not-covered', { costSkipReason: 'TOKENS_NOT_MONOTONIC' })
    const tokensOnly = reading('tokens-only', { costSkipReason: 'COST_NOT_REPORTED' })
    expect(pickReading(tokensOnly, tokensNotMonotonic)).toBe(tokensNotMonotonic)
    expect(pickReading(tokensNotMonotonic, tokensOnly)).toBe(tokensNotMonotonic)
  })

  it('keeps a cached COST_NOT_MONOTONIC against any other fresh reading', () => {
    expect(pickReading(NOT_MONOTONIC, reading('reported'))).toBe(NOT_MONOTONIC)
    expect(pickReading(NOT_MONOTONIC, reading('not-covered'))).toBe(NOT_MONOTONIC)
  })
})

describe('pickReading: append-only logs never go down', () => {
  const codex = (total, over = {}) => ({
    runtime: 'codex', sessionId: SID, status: 'tokens-only', costUsd: null, costSource: null, costSkipReason: 'COST_NOT_REPORTED',
    tokens: { input: total - 3, output: 1, cacheRead: 2, cacheCreation: 0 }, models: [{ id: 'gpt-6-luna', costUsd: null, outputTokens: null }],
    primaryModel: 'gpt-6-luna', records: 1, skipped: 0, warnings: [], readAt: 'T2', ...over,
  })

  it('a fresh claude cost below the cached cost → not covered, COST_NOT_MONOTONIC, no cost or tokens', () => {
    const cached = reading('reported', { costUsd: 4.5, tokens: { input: 1, output: 2, cacheRead: 3, cacheCreation: 4 }, primaryModel: 'm' })
    const fresh = reading('reported', { costUsd: 3, readAt: 'T2', records: 2, skipped: 0 })
    expect(pickReading(cached, fresh)).toEqual({
      ...fresh, status: 'not-covered', costUsd: null, costSource: null, costSkipReason: 'COST_NOT_MONOTONIC',
      tokens: null, models: [], primaryModel: null, warnings: [],
      activeMs: null, timeSkipReason: 'COST_NOT_MONOTONIC',
    })
  })

  it('an equal or higher fresh claude cost still wins', () => {
    const fresh = reading('reported', { costUsd: 1, readAt: 'T2' })
    expect(pickReading(reading('reported', { costUsd: 1 }), fresh)).toBe(fresh)
  })

  it('a fresh codex token total below the cached total → not covered, TOKENS_NOT_MONOTONIC', () => {
    expect(pickReading(codex(20), codex(10))).toMatchObject({ runtime: 'codex', status: 'not-covered', costSkipReason: 'TOKENS_NOT_MONOTONIC', tokens: null, models: [], primaryModel: null })
  })

  it('a higher fresh codex total wins; a total with a null part is not compared', () => {
    const higher = codex(30)
    expect(pickReading(codex(20), higher)).toBe(higher)
    const partial = codex(10, { tokens: { input: null, output: 1, cacheRead: 2, cacheCreation: 0 } })
    expect(pickReading(codex(20), partial)).toBe(partial)
  })

  it('a verdict made from the cache is permanent', () => {
    const verdict = pickReading(codex(20), codex(10))
    expect(pickReading(verdict, codex(40))).toBe(verdict)
  })
})

describe('pickReading: a cached priced reading', () => {
  const priced = reading('priced', { costUsd: 30, costSource: 'priced', costSkipReason: null })

  it('stays while the log is gone and yields to any fresh reading (its log exists, so it is priced again)', () => {
    expect(pickReading(priced, null)).toBe(priced)
    const noUsage = reading('not-covered', { readAt: 'T2' })
    expect(pickReading(priced, noUsage)).toBe(noUsage)
    const lower = reading('reported', { costUsd: 2, readAt: 'T2' })
    expect(pickReading(priced, lower)).toBe(lower)
  })
})

describe('pickReading: a later Claude process is not a decrease', () => {
  const partial = (costUsd, reportedFrom, over = {}) => reading('reported', { costUsd, reportedPartial: true, reportedFrom, firstUsageAt: '2026-11-21T02:16:00.000Z', readAt: 'T2', ...over })

  it('a fresh partial reading below a cached whole-session report wins', () => {
    const fresh = partial(1, '2026-11-21T05:20:00.000Z')
    expect(pickReading(reading('reported', { costUsd: 5 }), fresh)).toBe(fresh)
  })

  it('a fresh partial reading from a later process than the cached partial one wins', () => {
    const fresh = partial(1, '2026-11-21T06:00:00.000Z')
    expect(pickReading(partial(5, '2026-11-21T05:20:00.000Z', { readAt: 'T1' }), fresh)).toBe(fresh)
  })

  it('a cached COST_NOT_MONOTONIC (judged before the later-process rule) yields to a fresh claude partial reading', () => {
    const fresh = partial(1, '2026-11-21T05:20:00.000Z')
    expect(pickReading(NOT_MONOTONIC, fresh)).toBe(fresh)
  })

  it('a cached COST_NOT_MONOTONIC stays against a fresh whole-session reading, and for Codex', () => {
    expect(pickReading(NOT_MONOTONIC, reading('reported', { costUsd: 9, readAt: 'T2' }))).toBe(NOT_MONOTONIC)
    const codexVerdict = { ...NOT_MONOTONIC, runtime: 'codex' }
    expect(pickReading(codexVerdict, { ...partial(1, '2026-11-21T05:20:00.000Z'), runtime: 'codex' })).toBe(codexVerdict)
  })

  it('a lower partial reading from the same process is still COST_NOT_MONOTONIC', () => {
    const fresh = partial(1, '2026-11-21T05:20:00.000Z')
    expect(pickReading(partial(5, '2026-11-21T05:20:00.000Z', { readAt: 'T1' }), fresh)).toMatchObject({ status: 'not-covered', costSkipReason: 'COST_NOT_MONOTONIC' })
  })
})

describe('pickReading: Grok receipts never change, the fresh (newest) receipt wins wholesale', () => {
  const grok = (status, costSkipReason, over = {}) => ({ ...reading(status, { costSkipReason, readAt: 'T2', ...over }), runtime: 'grok' })

  it.each([
    ['an incomplete cached reading is replaced by a complete fresh one', grok('not-covered', 'USAGE_INCOMPLETE', { readAt: 'T1' }), grok('reported', null)],
    ['a partial fresh receipt keeps tokens and drops the cached cost', grok('reported', null, { readAt: 'T1' }), grok('tokens-only', 'COST_PARTIAL')],
    ['an incomplete fresh receipt makes the session not covered', grok('reported', null, { readAt: 'T1' }), grok('not-covered', 'USAGE_INCOMPLETE')],
    ['a lower fresh cost is not a verdict for receipts', grok('reported', null, { costUsd: 5, readAt: 'T1' }), grok('reported', null, { costUsd: 3 })],
  ])('%s', (_, cached, fresh) => {
    expect(pickReading(cached, fresh)).toBe(fresh)
  })

  it('no fresh receipt keeps the cache', () => {
    const cached = grok('reported', null)
    expect(pickReading(cached, null)).toBe(cached)
  })
})

it('cache.mjs re-exports the same pickReading', () => {
  expect(reExported).toBe(pickReading)
})
