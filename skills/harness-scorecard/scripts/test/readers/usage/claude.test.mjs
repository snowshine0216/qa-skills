import { describe, expect, it } from 'vitest'
import { readClaudeUsage } from '../../../lib/readers/usage/claude.mjs'

const READ_AT = '2026-11-16T10:00:00Z'
const SID = '5fa581b9-a0e8-484f-929e-3efec7c2b10e'

const model = (over = {}) => ({
  inputTokens: 10, outputTokens: 200, thinkingTokens: 5, cacheReadInputTokens: 3000,
  cacheCreationInputTokens: 400, webSearchRequests: 0, costUSD: 1.5, ...over,
})
const costState = (totalCostUSD, over = {}) => JSON.stringify({
  type: 'cost-state', sessionId: SID, totalCostUSD, totalAPIDuration: 1, totalDuration: 2, startTime: 3,
  modelUsage: { 'claude-opus-5-5': model({ costUSD: totalCostUSD }) }, hasUnknownModelCost: false, ...over,
})
const message = (text) => JSON.stringify({ type: 'user', sessionId: SID, message: { role: 'user', content: text } })
const read = (lines) => readClaudeUsage({ sessionId: SID, lines, readAt: READ_AT })

describe('readClaudeUsage: no usage', () => {
  it('returns NO_USAGE when there are no cost-state lines', () => {
    expect(read([message('hello')])).toEqual({
      runtime: 'claude', sessionId: SID, status: 'not-covered', costUsd: null, costSource: null,
      costSkipReason: 'NO_USAGE', tokens: null, models: [], primaryModel: null, records: 0, skipped: 0, warnings: [], readAt: READ_AT,
      activeMs: null, timeSkipReason: 'NO_USAGE',
    })
  })

  it.each([0, -1, null, 'NaN', Infinity])('drops records with totalCostUSD %j', (total) => {
    const reading = read([costState(total), costState(0)])
    expect(reading).toMatchObject({ status: 'not-covered', costSkipReason: 'NO_USAGE', records: 0 })
  })
})

describe('readClaudeUsage: reported', () => {
  it('uses the last nonzero record and ignores zero records after it', () => {
    const reading = read([costState(0), costState(2), message('x'), costState(5.25), costState(0)])
    expect(reading).toMatchObject({
      status: 'reported', costUsd: 5.25, costSource: 'reported', costSkipReason: null, records: 2, skipped: 0,
      tokens: { input: 10, output: 200, cacheRead: 3000, cacheCreation: 400 },
      models: [{ id: 'claude-opus-5-5', costUsd: 5.25, outputTokens: 200 }], primaryModel: 'claude-opus-5-5',
    })
  })

  it('keeps the reported total exactly, not the sum of model costs', () => {
    const line = costState(23.029, { modelUsage: { a: model({ costUSD: 20 }), b: model({ costUSD: 3 }) } })
    expect(read([line]).costUsd).toBe(23.029)
  })

  it('accepts equal consecutive totals as monotonic', () => {
    expect(read([costState(3), costState(3)])).toMatchObject({ status: 'reported', costUsd: 3, records: 2 })
  })

  it('sums tokens over models and sorts models by cost desc then id', () => {
    const modelUsage = {
      'claude-sonnet-5': model({ costUSD: 1, outputTokens: 50 }),
      'claude-haiku-5': model({ costUSD: 1, outputTokens: 20 }),
      'claude-opus-5-5': model({ costUSD: 8, outputTokens: 900 }),
    }
    const reading = read([costState(10, { modelUsage })])
    expect(reading.tokens).toEqual({ input: 30, output: 970, cacheRead: 9000, cacheCreation: 1200 })
    expect(reading.models).toEqual([
      { id: 'claude-opus-5-5', costUsd: 8, outputTokens: 900 },
      { id: 'claude-haiku-5', costUsd: 1, outputTokens: 20 },
      { id: 'claude-sonnet-5', costUsd: 1, outputTokens: 50 },
    ])
    expect(reading.primaryModel).toBe('claude-opus-5-5')
  })

  it('nulls a token category when any model lacks it or has a non-number', () => {
    const modelUsage = { a: model({ inputTokens: undefined }), b: model({ cacheReadInputTokens: '7' }) }
    const reading = read([costState(4, { modelUsage })])
    expect(reading.tokens).toEqual({ input: null, output: 400, cacheRead: null, cacheCreation: 800 })
  })

  it('has null tokens and no models when modelUsage is missing', () => {
    const reading = read([costState(4, { modelUsage: undefined })])
    expect(reading).toMatchObject({ status: 'reported', costUsd: 4, models: [], primaryModel: null })
    expect(reading.tokens).toEqual({ input: null, output: null, cacheRead: null, cacheCreation: null })
  })
})

describe('readClaudeUsage: skipped cost', () => {
  it('flags COST_NOT_MONOTONIC when nonzero totals go down', () => {
    const reading = read([costState(52.66), costState(0), costState(21.11)])
    expect(reading).toMatchObject({
      status: 'not-covered', costUsd: null, costSource: null, costSkipReason: 'COST_NOT_MONOTONIC',
      tokens: null, models: [], primaryModel: null, records: 2,
    })
  })

  it('keeps tokens but no cost when hasUnknownModelCost is true', () => {
    const reading = read([costState(6, { hasUnknownModelCost: true })])
    expect(reading).toMatchObject({
      status: 'tokens-only', costUsd: null, costSource: null, costSkipReason: 'UNKNOWN_MODEL_COST',
      tokens: { input: 10, output: 200, cacheRead: 3000, cacheCreation: 400 },
      models: [{ id: 'claude-opus-5-5', costUsd: null, outputTokens: 200 }], primaryModel: 'claude-opus-5-5',
    })
  })

  it('counts an unparseable cost-state line as skipped and ignores it', () => {
    const reading = read(['{"type":"cost-state","totalCostUSD":9', costState(2)])
    expect(reading).toMatchObject({ status: 'reported', costUsd: 2, skipped: 1, records: 1 })
  })

  it('ignores a line that only mentions cost-state inside another record', () => {
    const line = JSON.stringify({ type: 'assistant', inner: { type: 'cost-state', totalCostUSD: 99 } })
    expect(line).toContain('"type":"cost-state"')
    expect(read([line, costState(2)])).toMatchObject({ costUsd: 2, records: 1, skipped: 0 })
  })
})

describe('readClaudeUsage: model ids', () => {
  it('a valid reading always carries an empty warnings list', () => {
    expect(read([costState(2)]).warnings).toEqual([])
  })

  it('a modelUsage key that is not a plain model id becomes null and warns MODEL_ID_INVALID', () => {
    const modelUsage = { 'a secret note about the plan': model({ costUSD: 3 }), 'claude-haiku-5': model({ costUSD: 1 }) }
    const reading = read([costState(4, { modelUsage })])
    expect(reading).toMatchObject({ status: 'reported', costUsd: 4, primaryModel: null, warnings: ['MODEL_ID_INVALID'] })
    expect(reading.models).toEqual([{ id: null, costUsd: 3, outputTokens: 200 }, { id: 'claude-haiku-5', costUsd: 1, outputTokens: 200 }])
    expect(reading.tokens).toEqual({ input: 20, output: 400, cacheRead: 6000, cacheCreation: 800 })
    expect(JSON.stringify(reading)).not.toContain('secret')
  })
})

describe('readClaudeUsage: privacy', () => {
  it('never copies message text into the reading', () => {
    const secret = 'sk-ant-SECRET-do-not-leak-123'
    const lines = [message(`my key is ${secret}`), costState(1), message(`"type":"cost-state" ${secret}`)]
    const reading = read(lines)
    expect(reading.status).toBe('reported')
    expect(JSON.stringify(reading)).not.toContain(secret)
    expect(JSON.stringify(reading)).not.toContain('my key')
  })
})

describe('readClaudeUsage: a resumed session (the cost-state covers only its last process)', () => {
  const assistantAt = (ts) => JSON.stringify({ type: 'assistant', timestamp: ts, message: { model: 'claude-opus-5-5', content: [{ type: 'text', text: 'secret' }], usage: { input_tokens: 1 } } })
  const startedAt = (iso) => ({ startTime: Date.parse(iso) })

  it('flags a reported total whose process began after the first usage line, with both times; the numbers are unchanged', () => {
    const reading = read([assistantAt('2026-11-21T02:16:00.000Z'), costState(7.96, startedAt('2026-11-21T05:20:31.000Z'))])
    expect(reading).toMatchObject({ status: 'reported', costUsd: 7.96, reportedPartial: true, reportedFrom: '2026-11-21T05:20:31.000Z', firstUsageAt: '2026-11-21T02:16:00.000Z' })
    expect(JSON.stringify(reading)).not.toContain('secret')
  })

  it('a process that began within 2 minutes of the first usage line covers the session: no flag', () => {
    const reading = read([assistantAt('2026-11-21T02:16:00.000Z'), costState(7.96, startedAt('2026-11-21T02:17:59.000Z'))])
    expect(reading).not.toHaveProperty('reportedPartial')
  })

  it('no flag without a start time or a first usage line', () => {
    expect(read([costState(1, startedAt('2026-11-21T05:20:31.000Z'))])).not.toHaveProperty('reportedPartial')
    expect(read([assistantAt('2026-11-21T02:16:00.000Z'), costState(1, { startTime: 'soon' })])).not.toHaveProperty('reportedPartial')
  })
})

describe('readClaudeUsage: a resumed session whose first process ended (two cost-state records)', () => {
  const assistantAt = (ts) => JSON.stringify({ type: 'assistant', timestamp: ts, message: { model: 'claude-opus-5-5', usage: { input_tokens: 1 } } })
  const at = (iso) => ({ startTime: Date.parse(iso) })
  const A = '2026-11-21T02:16:00.000Z'
  const B = '2026-11-21T02:17:00.000Z'

  it('a lower total from a later process is a partial report, not COST_NOT_MONOTONIC', () => {
    const reading = read([assistantAt(A), costState(5, at(A)), costState(1, at(B))])
    expect(reading).toMatchObject({ status: 'reported', costUsd: 1, costSource: 'reported', records: 2, reportedPartial: true, reportedFrom: B, firstUsageAt: A })
  })

  it('without an assistant line, the first record start stands for the first usage', () => {
    expect(read([costState(5, at(A)), costState(1, at(B))])).toMatchObject({ status: 'reported', costUsd: 1, reportedPartial: true, reportedFrom: B, firstUsageAt: A })
  })

  it('keeps the latest process when it grows after the restart', () => {
    expect(read([costState(5, at(A)), costState(1, at(B)), costState(2, at(B))])).toMatchObject({ status: 'reported', costUsd: 2, reportedFrom: B })
  })

  it.each([
    ['the same start', [costState(5, at(A)), costState(1, at(A))]],
    ['an earlier start', [costState(5, at(B)), costState(1, at(A))]],
    ['no start', [costState(5, { startTime: undefined }), costState(1, { startTime: undefined })]],
    ['a drop inside the later process', [costState(5, at(A)), costState(2, at(B)), costState(1, at(B))]],
  ])('a drop at %s stays COST_NOT_MONOTONIC', (_label, lines) => {
    expect(read(lines)).toMatchObject({ status: 'not-covered', costSkipReason: 'COST_NOT_MONOTONIC' })
  })
})
