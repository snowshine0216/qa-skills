import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readGrokUsage } from '../../../lib/readers/usage/grok.mjs'

const READ_AT = '2026-11-17T10:00:00Z'
const SID = '0199f3c2-7a41-7d10-9e55-2b8c4f1a6d03'
const FIXTURE = readFileSync(join(import.meta.dirname, '../../fixtures/grok-usage/session.json'), 'utf8')
const base = JSON.parse(FIXTURE)
// The fixture with its `session` object changed: over = fields to set, drop = fields to remove.
const withSession = (over = {}, drop = []) => {
  const session = Object.fromEntries(Object.entries({ ...base.session, ...over }).filter(([k]) => !drop.includes(k)))
  return JSON.stringify({ ...base, session })
}
const read = (json) => readGrokUsage({ sessionId: SID, json, readAt: READ_AT })

describe('readGrokUsage: a complete receipt', () => {
  it('reports costUsdTicks / 1e10 and maps tokens into disjoint categories', () => {
    expect(read(FIXTURE)).toEqual({
      runtime: 'grok', sessionId: SID, status: 'reported', costUsd: 2.17345, costSource: 'reported', costSkipReason: null,
      tokens: { input: 231306, output: 41877, cacheRead: 1611904, cacheCreation: 0 },
      models: [{ id: 'grok-4.5', costUsd: null, outputTokens: null }], primaryModel: 'grok-4.5',
      records: 1, skipped: 0, readAt: READ_AT, warnings: [], activeMs: 512340, timeSkipReason: null,
    })
  })

  it('categories sum to totalTokens (cached read inside input, reasoning inside output)', () => {
    const { tokens } = read(FIXTURE)
    expect(tokens.input + tokens.cacheRead + tokens.output + tokens.cacheCreation).toBe(base.session.totalTokens)
  })

  it('ignores turns and modelUsage: no prompt text reaches the reading', () => {
    const reading = read(FIXTURE)
    expect(JSON.stringify(reading)).not.toContain('PLANTED-PROMPT-TEXT')
    expect(reading).not.toHaveProperty('turns')
  })
})

describe('readGrokUsage: cost skipped, tokens kept', () => {
  it('primaryModelId missing → tokens-only NO_PRIMARY_MODEL, no model', () => {
    expect(read(withSession({}, ['primaryModelId']))).toMatchObject({
      status: 'tokens-only', costUsd: null, costSource: null, costSkipReason: 'NO_PRIMARY_MODEL', models: [], primaryModel: null,
      tokens: { input: 231306, output: 41877, cacheRead: 1611904, cacheCreation: 0 },
    })
  })

  it('costIsPartial: true → tokens-only COST_PARTIAL; the model stays', () => {
    expect(read(withSession({ costIsPartial: true }))).toMatchObject({
      status: 'tokens-only', costUsd: null, costSource: null, costSkipReason: 'COST_PARTIAL', primaryModel: 'grok-4.5',
    })
  })

  it('costIsPartial: false and usageIsIncomplete: false behave like absent flags', () => {
    expect(read(withSession({ costIsPartial: false, usageIsIncomplete: false }))).toMatchObject({ status: 'reported', costUsd: 2.17345 })
  })

  it('costUsdTicks missing → tokens-only COST_FIELD_MISSING, never 0', () => {
    expect(read(withSession({}, ['costUsdTicks']))).toMatchObject({ status: 'tokens-only', costUsd: null, costSkipReason: 'COST_FIELD_MISSING' })
  })
})

describe('readGrokUsage: model ids', () => {
  it('a primaryModelId that is not a plain model id becomes null: no cost, warning MODEL_ID_INVALID', () => {
    const reading = read(withSession({ primaryModelId: 'grok 4.5 (my private notes)' }))
    expect(reading).toMatchObject({
      status: 'tokens-only', costUsd: null, costSkipReason: 'NO_PRIMARY_MODEL', models: [], primaryModel: null, warnings: ['MODEL_ID_INVALID'],
    })
    expect(JSON.stringify(reading)).not.toContain('private')
  })
})

describe('readGrokUsage: not covered', () => {
  it('usageIsIncomplete: true → not-covered USAGE_INCOMPLETE with no tokens and no cost', () => {
    expect(read(withSession({ usageIsIncomplete: true }))).toMatchObject({
      status: 'not-covered', costUsd: null, costSkipReason: 'USAGE_INCOMPLETE', tokens: null, models: [], primaryModel: null, records: 1,
    })
  })

  it.each([
    ['No usage recorded for session 0199f3c2', 'NO_USAGE'],
    ['{"error":"GROK_SESSION_ID unset"}', 'NO_USAGE'],
    ['{ not json', 'RECEIPT_UNPARSEABLE'],
    ['{"turns":[]}', 'RECEIPT_UNPARSEABLE'],
    ['[1,2]', 'RECEIPT_UNPARSEABLE'],
  ])('%j → not-covered %s', (json, reason) => {
    expect(read(json)).toMatchObject({ status: 'not-covered', costSkipReason: reason, tokens: null, costUsd: null, records: 0 })
  })

  it('an error file (grok usage failed) → not-covered NO_USAGE; its text is never kept', () => {
    const reading = readGrokUsage({ sessionId: SID, error: 'Error: No usage recorded PLANTED', readAt: READ_AT })
    expect(reading).toMatchObject({ status: 'not-covered', costSkipReason: 'NO_USAGE', records: 0 })
    expect(JSON.stringify(reading)).not.toContain('PLANTED')
  })

  it('every token field missing → not-covered NO_USAGE', () => {
    expect(read(withSession({}, ['inputTokens', 'cachedReadTokens', 'outputTokens', 'cacheCreationTokens']))).toMatchObject({ status: 'not-covered', costSkipReason: 'NO_USAGE' })
  })
})

describe('readGrokUsage: missing or renamed token fields', () => {
  it('cachedReadTokens missing → cacheRead and input null (input cannot be split), never 0', () => {
    expect(read(withSession({}, ['cachedReadTokens'])).tokens).toEqual({ input: null, output: 41877, cacheRead: null, cacheCreation: 0 })
  })

  it('outputTokens renamed → output null, the rest kept', () => {
    expect(read(withSession({ outTokens: 41877 }, ['outputTokens'])).tokens).toEqual({ input: 231306, output: null, cacheRead: 1611904, cacheCreation: 0 })
  })

  it('a non-number or negative field counts as missing', () => {
    expect(read(withSession({ cacheCreationTokens: '0', outputTokens: -1 })).tokens).toMatchObject({ cacheCreation: null, output: null })
  })
})

describe('readGrokUsage: totalTokens check', () => {
  it('a sum that disagrees with totalTokens → TOKENS_TOTAL_MISMATCH, tokens still mapped', () => {
    expect(read(withSession({ totalTokens: 999 }))).toMatchObject({ status: 'reported', warnings: ['TOKENS_TOTAL_MISMATCH'] })
  })

  it('cacheCreation that only fits inside inputTokens → TOKENS_TOTAL_MISMATCH and CACHE_CREATION_INSIDE_INPUT', () => {
    expect(read(withSession({ cacheCreationTokens: 500 })).warnings).toEqual(['TOKENS_TOTAL_MISMATCH', 'CACHE_CREATION_INSIDE_INPUT'])
  })

  it('cacheCreation outside inputTokens (the total includes it) → no warning', () => {
    expect(read(withSession({ cacheCreationTokens: 500, totalTokens: 1885587 })).warnings).toEqual([])
  })

  it('no check while totalTokens or a part is missing', () => {
    expect(read(withSession({}, ['totalTokens'])).warnings).toEqual([])
    expect(read(withSession({}, ['cachedReadTokens'])).warnings).toEqual([])
  })
})
