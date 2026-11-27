import { describe, expect, it } from 'vitest'
import { sessionJsonCost } from '../../lib/metrics/sessionJson.mjs'
// Parity only (tests may reach across skills): the scorecard reader whose field rules sessionJson.mjs copies.
import { readingOfSessionJson } from '../../../../harness-scorecard/scripts/lib/readers/areview/sessionLogReading.mjs'
import { sessionJson } from './sessionFixtures.mjs'

describe('sessionJsonCost', () => {
  it('maps a reported session: cost, wall and AI seconds, the costliest model and the tokens summed over modelUsage', () => {
    expect(sessionJsonCost(sessionJson())).toEqual({
      sessionId: 'sched-a-1', usd: 3.16, costSource: 'reported', wallSeconds: 219.556, aiSeconds: 536.65,
      model: 'claude-opus-5-5', tokens: { input: 101, output: 202, cacheRead: 303, cacheCreation: 404 }, isError: false,
    })
  })

  it('an is_error session keeps its reported cost and says isError', () => {
    expect(sessionJsonCost(sessionJson({ is_error: true, subtype: 'error_max_turns' }))).toMatchObject({ usd: 3.16, costSource: 'reported', isError: true })
  })

  it('a session with no total_cost_usd is unavailable: usd null (never 0), tokens still read', () => {
    const { total_cost_usd: _drop, ...rest } = sessionJson()
    expect(sessionJsonCost(rest)).toMatchObject({ usd: null, costSource: 'unavailable', tokens: { input: 101 } })
    expect(sessionJsonCost(sessionJson({ total_cost_usd: 'n/a' }))).toMatchObject({ usd: null, costSource: 'unavailable' })
  })

  it('no modelUsage: top-level usage gives the tokens and the model is unknown (null)', () => {
    expect(sessionJsonCost(sessionJson({ modelUsage: undefined }))).toMatchObject({ model: null, tokens: { input: 10, output: 20, cacheRead: 30, cacheCreation: 40 } })
  })

  it('a missing or negative duration is null, never 0', () => {
    expect(sessionJsonCost(sessionJson({ duration_ms: undefined, duration_api_ms: -1 }))).toMatchObject({ wallSeconds: null, aiSeconds: null })
  })

  it('rejects a non-object or an unsafe session id', () => {
    expect(sessionJsonCost(null)).toEqual({ problem: 'NOT_SESSION_RESULT' })
    expect(sessionJsonCost([])).toEqual({ problem: 'NOT_SESSION_RESULT' })
    expect(sessionJsonCost(sessionJson({ session_id: '../x' }))).toEqual({ problem: 'SESSION_ID' })
  })

  it.each([
    ['default', sessionJson()],
    ['error', sessionJson({ is_error: true })],
    ['no cost', sessionJson({ total_cost_usd: undefined })],
    ['no modelUsage', sessionJson({ modelUsage: undefined })],
    ['bad model id', sessionJson({ modelUsage: { 'bad model!': { inputTokens: 1, outputTokens: 1, cacheReadInputTokens: 1, cacheCreationInputTokens: 1, costUSD: 9 } } })],
    ['partial tokens', sessionJson({ modelUsage: { 'claude-opus-5-5': { inputTokens: 1, costUSD: 1 } } })],
  ])('applies the same field rules as the scorecard reader (%s)', (_name, json) => {
    const mine = sessionJsonCost(json)
    const { reading, wallMs, isError } = readingOfSessionJson(json)
    expect(mine.usd).toBe(reading.costUsd)
    expect(mine.tokens).toEqual(reading.tokens)
    expect(mine.model).toBe(reading.primaryModel)
    expect(mine.aiSeconds === null ? null : Math.round(mine.aiSeconds * 1000)).toBe(reading.activeMs)
    expect(mine.wallSeconds === null ? null : Math.round(mine.wallSeconds * 1000)).toBe(wallMs)
    expect(mine.isError).toBe(isError)
  })
})
