// AI active time on usage readings (SPEC-by-function §4): reported only, never estimated.
import { describe, expect, it } from 'vitest'
import { cachedReading } from '../../../lib/readers/usage/cacheShape.mjs'
import { readClaudeUsage } from '../../../lib/readers/usage/claude.mjs'
import { readCodexUsage } from '../../../lib/readers/usage/codex.mjs'
import { buildSessionRow, notCoveredReading } from '../../../lib/readers/usage/sessionRows.mjs'

const READ_AT = '2026-11-16T10:00:00Z'
const SID = '5fa581b9-a0e8-484f-929e-3efec7c2b10e'
const usage = { 'claude-opus-5-5': { inputTokens: 1, outputTokens: 2, cacheReadInputTokens: 3, cacheCreationInputTokens: 4, costUSD: 2 } }
const costState = (over = {}) => JSON.stringify({
  type: 'cost-state', totalCostUSD: 2, totalAPIDuration: 600000, totalToolDuration: 120000, totalDuration: 9000000,
  modelUsage: usage, hasUnknownModelCost: false, ...over,
})
const claude = (lines) => readClaudeUsage({ sessionId: SID, lines, readAt: READ_AT })

describe('Claude: active time = totalAPIDuration + totalToolDuration of the record the cost came from', () => {
  it('adds the two durations of the last record; wall time is never used', () => {
    const reading = claude([costState({ totalCostUSD: 1, totalAPIDuration: 1, totalToolDuration: 1 }), costState()])
    expect(reading).toMatchObject({ activeMs: 720000, timeSkipReason: null })
  })

  it('a tokens-only reading still has its time', () => {
    expect(claude([costState({ hasUnknownModelCost: true })])).toMatchObject({ status: 'tokens-only', activeMs: 720000 })
  })

  it.each([
    [{ totalToolDuration: undefined }],
    [{ totalAPIDuration: 'x' }],
    [{ totalToolDuration: -5 }],
  ])('a missing or bad duration gives null with TIME_FIELD_MISSING (%j)', (over) => {
    expect(claude([costState(over)])).toMatchObject({ status: 'reported', activeMs: null, timeSkipReason: 'TIME_FIELD_MISSING' })
  })

  it('no usage: no time, same reason as the cost', () => {
    expect(claude([])).toMatchObject({ activeMs: null, timeSkipReason: 'NO_USAGE' })
  })
})

describe('Codex and runtimes without a reader (the Grok receipt reader is removed, SPEC-verify-areview-cost §4.2)', () => {
  it('Codex reports no time', () => {
    const line = JSON.stringify({ type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 5, cached_input_tokens: 1, output_tokens: 2, total_tokens: 7 } } } })
    expect(readCodexUsage({ sessionId: 's', lines: [line], readAt: READ_AT })).toMatchObject({ activeMs: null, timeSkipReason: 'TIME_NOT_REPORTED' })
  })

  it('a session with no reader has no time', () => {
    expect(notCoveredReading('cursor', 's', 'NO_READER')).toMatchObject({ activeMs: null, timeSkipReason: 'NO_READER' })
  })
})

describe('cache and session row', () => {
  const reading = claude([costState()])

  it('a cached reading keeps activeMs; a cache file from before the field loads with TIME_NOT_CACHED', () => {
    expect(cachedReading(JSON.parse(JSON.stringify(reading)), { runtime: 'claude', sessionId: SID })).toMatchObject({ activeMs: 720000, timeSkipReason: null })
    const { activeMs, timeSkipReason, ...old } = reading
    expect(cachedReading(old, { runtime: 'claude', sessionId: SID })).toMatchObject({ activeMs: null, timeSkipReason: 'TIME_NOT_CACHED' })
  })

  it('a cached activeMs that is not a number drops the cache entry', () => {
    expect(cachedReading({ ...reading, activeMs: 'long' }, { runtime: 'claude', sessionId: SID })).toBe(null)
  })

  it('the session row carries activeMs in its facts', () => {
    const row = buildSessionRow({ runtime: 'claude', sessionId: SID, stamps: [{ skill: 'qa-test-run', runDir: 'r', startedAt: '2026-11-16T01:00:00Z' }] }, reading, READ_AT)
    expect(row.facts).toMatchObject({ activeMs: 720000, timeSkipReason: null })
  })
})
