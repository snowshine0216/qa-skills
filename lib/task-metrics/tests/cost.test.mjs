import { describe, it, expect } from 'vitest'
import { LLM_RATE_AUTHORITY } from '../../run-trace/metrics/rateAuthority.mjs'
import { costRow } from '../../run-trace/usage/usageCost.mjs'
import { costSessionUsage } from '../cost.mjs'

const entry = (model, ts, t = {}) => ({
  ts, model, input: t.input ?? 0, output: t.output ?? 0, cacheRead: t.cacheRead ?? 0,
  cacheCreation: (t.c5m ?? 0) + (t.c1h ?? 0), cacheCreation5m: t.c5m ?? 0, cacheCreation1h: t.c1h ?? 0,
})

const OPUS = 'claude-opus-5-5'
const SONNET = 'claude-sonnet-5-5'
const main = [entry(OPUS, '2026-11-26T04:00:00.000Z', { input: 1_000_000 }), entry(OPUS, '2026-11-26T04:30:00.000Z', { output: 100_000 })]
const judge = [entry(SONNET, '2026-11-26T04:10:00.000Z', { input: 1_000_000 }), entry(SONNET, '2026-11-26T04:05:00.000Z', { output: 1_000_000 })]
const hand = [entry('mystery-model', '2026-11-26T04:20:00.000Z', { input: 10 })]

describe('costSessionUsage: main thread and subagents', () => {
  it('prices the main thread and each subagent with the shared rate table', () => {
    const res = costSessionUsage({ main, subagents: [{ id: 'a1', agentType: 'automation-review-judge', usage: judge, task: 'Judge c1' }] })
    expect(res.main.usd).toBeCloseTo(4 + 2, 9)
    expect(res.bySubagent.a1.usd).toBeCloseTo(2 + 10, 9)
    expect(res.bySubagent.a1).toMatchObject({ agentType: 'automation-review-judge', file: 'agent-a1.jsonl', task: 'Judge c1', firstAt: '2026-11-26T04:05:00.000Z', lastAt: '2026-11-26T04:10:00.000Z' })
    expect(res.usd).toBeCloseTo(18, 9)
    expect(res.tokens).toEqual({ input: 2_000_000, output: 1_100_000, cacheRead: 0, cacheCreation: 0 })
    expect(res.unpriced).toEqual([])
  })

  it('gives the session total exactly as costRow over all entries, main first', () => {
    const res = costSessionUsage({ main, subagents: [{ id: 'a1', usage: judge }] })
    const row = costRow([...main, ...judge], LLM_RATE_AUTHORITY)
    expect(res.usd).toBe(row.usd)
    expect(res.tokens).toEqual(row.tokens)
    expect(res.models).toEqual(row.byModel)
  })

  it('names the per-model split of each part', () => {
    const res = costSessionUsage({ main, subagents: [] })
    expect(Object.keys(res.main.models)).toEqual([OPUS])
    expect(res.main.models[OPUS].tokens.output).toBe(100_000)
    expect(res.main).toMatchObject({ firstAt: '2026-11-26T04:00:00.000Z', lastAt: '2026-11-26T04:30:00.000Z' })
  })

  it('accepts a plain array as main-thread usage', () => {
    const res = costSessionUsage(main)
    expect(res.usd).toBeCloseTo(6, 9)
    expect(res.bySubagent).toEqual({})
  })

  it('omits task when the subagent has none', () => {
    expect('task' in costSessionUsage({ main: [], subagents: [{ id: 'a1', usage: judge }] }).bySubagent.a1).toBe(false)
  })
})

describe('costSessionUsage: unknown is never 0', () => {
  it('nulls the USD of a part with an unpriced model and lists the model', () => {
    const res = costSessionUsage({ main, subagents: [{ id: 'h1', usage: hand }] })
    expect(res.bySubagent.h1.usd).toBeNull()
    expect(res.bySubagent.h1.tokens.input).toBe(10)
    expect(res.main.usd).toBeCloseTo(6, 9)
    expect(res.usd).toBeNull()
    expect(res.unpriced).toEqual(['mystery-model'])
  })

  it('takes a rate table override', () => {
    const rates = { ...LLM_RATE_AUTHORITY, models: { ...LLM_RATE_AUTHORITY.models, 'mystery-model': { input: 1, output: 1, cache_read: 0, cache_creation: 0 } } }
    expect(costSessionUsage({ main: [], subagents: [{ id: 'h1', usage: hand }] }, { rates }).usd).toBeCloseTo(0.00001, 12)
  })
})

describe('costSessionUsage: empty and immutable', () => {
  it('gives zero cost and null times for no usage', () => {
    const res = costSessionUsage({ main: [], subagents: [] })
    expect(res).toMatchObject({ usd: 0, unpriced: [], bySubagent: {}, main: { usd: 0, firstAt: null, lastAt: null } })
  })

  it('never mutates its input', () => {
    const input = Object.freeze({ main: Object.freeze([...main]), subagents: Object.freeze([Object.freeze({ id: 'a1', usage: Object.freeze([...judge]) })]) })
    expect(() => costSessionUsage(input)).not.toThrow()
  })
})
