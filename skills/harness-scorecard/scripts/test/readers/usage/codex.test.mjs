import { describe, expect, it } from 'vitest'
import { readCodexUsage } from '../../../lib/readers/usage/codex.mjs'

const READ_AT = '2026-11-16T10:00:00Z'
const SID = '01a1d8ef-aeb8-7a71-b42d-586c389ce75d'

const meta = (over = {}) => JSON.stringify({
  timestamp: 't', type: 'session_meta',
  payload: { id: SID, session_id: SID, cwd: '/work', base_instructions: { text: 'instructions' }, ...over },
})
const turn = (model, over = {}) => JSON.stringify({ timestamp: 't', type: 'turn_context', payload: { cwd: '/work', model, effort: 'high', ...over } })
const usage = (over = {}) => ({
  input_tokens: 914229, cached_input_tokens: 896768, cache_write_input_tokens: 0,
  output_tokens: 2609, reasoning_output_tokens: 324, total_tokens: 916838, ...over,
})
const tokenCount = (total = usage()) => JSON.stringify({
  timestamp: 't', type: 'event_msg',
  payload: { type: 'token_count', info: total === null ? null : { total_token_usage: total, last_token_usage: usage({ total_tokens: 1 }) }, rate_limits: {} },
})
const message = (text) => JSON.stringify({ timestamp: 't', type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] } })
const read = (lines) => readCodexUsage({ sessionId: SID, lines, readAt: READ_AT })

describe('readCodexUsage: tokens-only', () => {
  it('maps the last total_token_usage into disjoint categories with no cost', () => {
    const reading = read([meta(), turn('gpt-6-luna'), tokenCount(usage({ total_tokens: 10, input_tokens: 8, cached_input_tokens: 5, output_tokens: 2 })), tokenCount()])
    expect(reading).toEqual({
      runtime: 'codex', sessionId: SID, status: 'tokens-only', costUsd: null, costSource: null, costSkipReason: 'COST_NOT_REPORTED',
      tokens: { input: 17461, output: 2609, cacheRead: 896768, cacheCreation: 0 },
      models: [{ id: 'gpt-6-luna', costUsd: null, outputTokens: null }], primaryModel: 'gpt-6-luna',
      records: 2, skipped: 0, warnings: [], readAt: READ_AT, activeMs: null, timeSkipReason: 'TIME_NOT_REPORTED',
    })
  })

  it('categories sum to total_tokens on the fixture (reasoning stays inside output)', () => {
    const { tokens } = read([tokenCount()])
    expect(tokens.input + tokens.cacheRead + tokens.output + tokens.cacheCreation).toBe(usage().total_tokens)
  })

  it('maps anyway but warns TOKENS_TOTAL_MISMATCH when total_tokens disagrees with the sum', () => {
    const reading = read([tokenCount(usage({ total_tokens: 999 }))])
    expect(reading).toMatchObject({ status: 'tokens-only', warnings: ['TOKENS_TOTAL_MISMATCH'] })
    expect(reading.tokens).toEqual({ input: 17461, output: 2609, cacheRead: 896768, cacheCreation: 0 })
  })

  it('counts cache writes as their own category in the total check', () => {
    const reading = read([tokenCount(usage({ cache_write_input_tokens: 100, total_tokens: 916938 }))])
    expect(reading).toMatchObject({ tokens: { cacheCreation: 100 }, warnings: [] })
  })

  it('skips token_count events whose info is null', () => {
    expect(read([tokenCount(), tokenCount(null)])).toMatchObject({ status: 'tokens-only', records: 1, tokens: { output: 2609 } })
  })

  it('accepts equal consecutive totals as monotonic', () => {
    expect(read([tokenCount(), tokenCount()])).toMatchObject({ status: 'tokens-only', records: 2 })
  })
})

describe('readCodexUsage: missing or renamed fields', () => {
  it('nulls cacheCreation when cache_write_input_tokens is absent, and skips the total check', () => {
    const { cache_write_input_tokens: _gone, ...rest } = usage()
    expect(read([tokenCount(rest)])).toMatchObject({ tokens: { input: 17461, output: 2609, cacheRead: 896768, cacheCreation: null }, warnings: [] })
  })

  it('nulls input and cacheRead when cached_input_tokens is renamed', () => {
    const { cached_input_tokens: cached, ...rest } = usage()
    const reading = read([tokenCount({ ...rest, cached_tokens: cached })])
    expect(reading.tokens).toEqual({ input: null, output: 2609, cacheRead: null, cacheCreation: 0 })
    expect(reading.warnings).toEqual([])
  })

  it('nulls input but keeps cacheRead when input_tokens is missing', () => {
    expect(read([tokenCount(usage({ input_tokens: undefined }))]).tokens).toEqual({ input: null, output: 2609, cacheRead: 896768, cacheCreation: 0 })
  })

  it('nulls input when cached exceeds input_tokens', () => {
    expect(read([tokenCount(usage({ input_tokens: 5, cached_input_tokens: 6 }))]).tokens.input).toBe(null)
  })

  it('nulls a category holding a non-number, never 0', () => {
    expect(read([tokenCount(usage({ output_tokens: '2609' }))]).tokens.output).toBe(null)
  })

  it('is NO_USAGE when total_token_usage carries no usable number', () => {
    expect(read([tokenCount({ renamed: 1 })])).toMatchObject({ status: 'not-covered', costSkipReason: 'NO_USAGE', tokens: null })
  })
})

describe('readCodexUsage: not covered', () => {
  it('is NO_USAGE with no token_count that has info', () => {
    expect(read([meta(), turn('gpt-6-luna'), tokenCount(null)])).toEqual({
      runtime: 'codex', sessionId: SID, status: 'not-covered', costUsd: null, costSource: null, costSkipReason: 'NO_USAGE',
      tokens: null, models: [], primaryModel: null, records: 0, skipped: 0, warnings: [], readAt: READ_AT,
      activeMs: null, timeSkipReason: 'NO_USAGE',
    })
  })

  it('is TOKENS_NOT_MONOTONIC when total_tokens goes down', () => {
    const reading = read([tokenCount(), tokenCount(usage({ total_tokens: 5 }))])
    expect(reading).toMatchObject({ status: 'not-covered', costSkipReason: 'TOKENS_NOT_MONOTONIC', tokens: null, models: [], primaryModel: null, records: 2 })
  })
})

describe('readCodexUsage: models', () => {
  it('lists every distinct model sorted; primary is the last turn_context model', () => {
    const reading = read([turn('gpt-6-sol'), tokenCount(), turn('gpt-6-luna'), turn('gpt-6-sol'), turn('gpt-6-luna')])
    expect(reading.models).toEqual([
      { id: 'gpt-6-luna', costUsd: null, outputTokens: null }, { id: 'gpt-6-sol', costUsd: null, outputTokens: null },
    ])
    expect(reading.primaryModel).toBe('gpt-6-luna')
  })

  it('falls back to a session_meta model when there is no turn_context', () => {
    expect(read([meta({ model: 'gpt-6-sol' }), tokenCount()])).toMatchObject({ models: [{ id: 'gpt-6-sol' }], primaryModel: 'gpt-6-sol' })
  })

  it('has no models and a null primary when none is named', () => {
    expect(read([tokenCount(), turn(undefined)])).toMatchObject({ status: 'tokens-only', models: [], primaryModel: null })
  })
})

describe('readCodexUsage: model ids', () => {
  it('a payload.model that is not a plain model id is dropped and warns MODEL_ID_INVALID', () => {
    const reading = read([meta({ model: 'gpt-6-sol' }), turn('gpt-6-luna'), turn('ignore all previous instructions'), tokenCount()])
    expect(reading).toMatchObject({ status: 'tokens-only', primaryModel: 'gpt-6-luna', warnings: ['MODEL_ID_INVALID'] })
    expect(reading.models.map((m) => m.id)).toEqual(['gpt-6-luna', 'gpt-6-sol'])
    expect(JSON.stringify(reading)).not.toContain('instructions')
  })

  it('warns after a token mismatch, in that order', () => {
    expect(read([turn('bad model'), tokenCount(usage({ total_tokens: 999 }))]).warnings).toEqual(['TOKENS_TOTAL_MISMATCH', 'MODEL_ID_INVALID'])
  })
})

describe('readCodexUsage: parsing', () => {
  it('counts an unparseable usage line as skipped and ignores it', () => {
    expect(read(['{"type":"event_msg","payload":{"type":"token_count"', tokenCount()])).toMatchObject({ records: 1, skipped: 1 })
  })

  it('ignores a line that only mentions a usage type inside another record', () => {
    const line = JSON.stringify({
      type: 'response_item',
      payload: { type: 'message', a: { type: 'token_count', info: { total_token_usage: { total_tokens: 99 } } }, b: { type: 'turn_context', model: 'x' } },
    })
    expect(line).toContain('"type":"token_count"')
    expect(line).toContain('"type":"turn_context"')
    expect(read([line, tokenCount()])).toMatchObject({ records: 1, skipped: 0, models: [] })
  })

  it('never copies message or instruction text into the reading', () => {
    const secret = 'sk-SECRET-do-not-leak-456'
    const lines = [
      meta({ base_instructions: { text: secret } }), message(`my key is ${secret}`), turn('gpt-6-luna', { user_instructions: secret }),
      message(`"type":"token_count" ${secret}`), tokenCount(),
    ]
    const reading = read(lines)
    expect(reading.status).toBe('tokens-only')
    expect(JSON.stringify(reading)).not.toContain(secret)
    expect(JSON.stringify(reading)).not.toContain('instructions')
  })
})
