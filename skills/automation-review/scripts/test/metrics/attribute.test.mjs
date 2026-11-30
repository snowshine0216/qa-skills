import { describe, expect, it } from 'vitest'
import { attributeCosts } from '../../lib/metrics/attribute.mjs'

const tokenCount = (tokens) => ({ input: tokens, output: 0, cacheRead: 0, cacheCreation: 0 })
const sub = (usd, firstAt, lastAt, task, tokens = 100) => ({ usd, tokens: tokenCount(tokens), models: { 'claude-sonnet-5-5': { tokens: 1, usd } }, firstAt, lastAt, agentType: 'x', file: 'a', task })
const session = (id, usd, main, bySubagent, over = {}) => {
  const parts = Object.values(bySubagent)
  const tokens = parts.reduce((sum, p) => sum + p.tokens.input, 40)
  return { id, role: 'run', fixCaseId: null, found: true, cost: { usd, tokens: tokenCount(tokens), main: { usd: main, tokens: tokenCount(40) }, bySubagent }, ...over }
}
const OUT = (n) => `/run/judgment/out/${n}.json`

const judge = (n, caseIds, stage = 'judge') => ({ stage, outputFile: OUT(n), caseIds })

describe('attributeCosts', () => {
  it('matches a subagent by the output_file in its task and splits a judge cost evenly over its cases', () => {
    const s = session('s1', 10, 4, { a: sub(6, '2026-11-26T04:00:00.000Z', '2026-11-26T04:02:00.000Z', `write to ${OUT('c1')} now`) })
    const out = attributeCosts({ sessions: [s], requests: [judge('c1', ['A', 'B', 'C'])] })
    expect(out.source).toBe('transcript')
    expect(out.requests[0]).toMatchObject({ usd: 6, elapsed: 120, matched: true, model: 'claude-sonnet-5-5' })
    expect(out.requests[0].usd / 3).toBe(2)
    expect(out.runRemainder).toBeCloseTo(4)
    expect(out.requests[0].tokens).toBe(100)
    expect(out.runUsage.tokens).toBe(40)
  })

  it('keeps measured tokens when a transcript model has no rate', () => {
    const part = sub(null, '2026-11-26T04:00:00.000Z', '2026-11-26T04:02:00.000Z', OUT('c1'), 250)
    part.models = { 'gpt-future': { tokens: 250, usd: null } }
    const s = session('s1', null, null, { a: part })
    const out = attributeCosts({ sessions: [s], requests: [judge('c1', ['A', 'B'])] })
    expect(out.source).toBe('unavailable')
    expect(out.requests[0]).toMatchObject({ usd: null, tokens: 250, matched: true, model: 'gpt-future' })
    expect(out.runUsage.tokens).toBe(40)
  })

  it('assigns a judge and its repair, which share one output_file, by start time', () => {
    const task = `Output: ${OUT('c1')}`
    const s = session('s1', 5, 0, {
      late: sub(3, '2026-11-26T05:00:00.000Z', '2026-11-26T05:01:00.000Z', task),
      early: sub(2, '2026-11-26T04:00:00.000Z', '2026-11-26T04:01:00.000Z', task),
    })
    const out = attributeCosts({ sessions: [s], requests: [judge('c1', ['A']), judge('c1', ['A'], 'judge-repair')] })
    expect(out.requests.map((r) => r.usd)).toEqual([2, 3])
  })

  it('keeps the sum over requests, run remainder and fix remainder equal to the sessions total', () => {
    const s1 = session('s1', 10, 4, { a: sub(6, '2026-11-26T04:00:00.000Z', '2026-11-26T04:02:00.000Z', OUT('c1')) })
    const s2 = session('s2', 7, 3, { f: sub(4, '2026-11-26T06:00:00.000Z', '2026-11-26T06:09:00.000Z', '/run/fix/work/fix_plan.json') }, { role: 'fix', fixCaseId: 'A' })
    const unmatched = session('s3', 1, 0, { z: sub(1, '2026-11-26T07:00:00.000Z', '2026-11-26T07:01:00.000Z', 'nothing') })
    const out = attributeCosts({
      sessions: [s1, s2, unmatched],
      requests: [judge('c1', ['A', 'B']), { stage: 'fix', outputFile: '/run/fix/work/fix_plan.json', caseIds: ['A'] }],
    })
    const total = out.requests.reduce((s, r) => s + r.usd, 0) + out.runRemainder + Object.values(out.fixRemainder).reduce((s, v) => s + v, 0)
    expect(total).toBeCloseTo(18)
    expect(out.fixRemainder).toEqual({ A: 3 })
    expect(out.runRemainder).toBeCloseTo(4 + 1)
  })

  it('is unavailable with null costs when a session has no transcript, or there is no session', () => {
    const missing = { id: 's1', role: 'run', fixCaseId: null, found: false, cost: null }
    expect(attributeCosts({ sessions: [missing], requests: [judge('c1', ['A'])] })).toMatchObject({ source: 'unavailable', runRemainder: null })
    expect(attributeCosts({ sessions: [], requests: [] }).source).toBe('unavailable')
    expect(attributeCosts({ sessions: [{ ...missing, found: true, cost: { usd: null, main: { usd: null }, bySubagent: {} } }], requests: [] }).source).toBe('unavailable')
  })

  it('gives each claimed request its session thinking effort, and the run, hand and fix efforts by session role', () => {
    const s1 = session('s1', 10, 4, { a: sub(6, '2026-11-26T04:00:00.000Z', '2026-11-26T04:02:00.000Z', OUT('c1')) })
    const withEffort = (s, e) => ({ ...s, cost: { ...s.cost, thinkingEffort: e } })
    const hand = withEffort(session('s2', 1, 1, {}, { role: 'hand' }), 'medium')
    const fix = withEffort(session('s3', 2, 2, {}, { role: 'fix', fixCaseId: 'A' }), 'low')
    const out = attributeCosts({ sessions: [withEffort(s1, 'high/xhigh'), hand, fix], requests: [judge('c1', ['A']), judge('c2', ['B'])] })
    expect(out.requests.map((r) => r.effort)).toEqual(['high/xhigh', null])
    expect(out.efforts).toEqual({ run: 'high/xhigh', hand: 'medium', fix: { A: 'low' } })
  })

  it('names the session model for a role whose window holds no usage, the same scope as its effort', () => {
    const idle = session('s1', 0, 0, {}, { cost: { usd: 0, tokens: tokenCount(0), main: { usd: 0, tokens: tokenCount(0), models: {} }, bySubagent: {}, thinkingEffort: 'high', sessionModel: 'gpt-6.2-sol' } })
    const hand = session('h1', 0, 0, {}, { role: 'hand', cost: { usd: 0, tokens: tokenCount(0), main: { usd: 0, tokens: tokenCount(0), models: {} }, bySubagent: {}, sessionModel: 'claude-sonnet-5-5' } })
    const out = attributeCosts({ sessions: [idle, hand], requests: [] })
    expect(out.models).toMatchObject({ run: 'gpt-6.2-sol', hand: 'claude-sonnet-5-5' })
    expect(out.efforts.run).toBe('high')
  })

  it('names the session model for a file session that used no tokens in its window', () => {
    const file = session('f1', 0, 0, {}, { role: 'file', startedAt: '2026-11-28T09:00:00Z', endedAt: '2026-11-28T09:01:00Z', cost: { usd: 0, tokens: tokenCount(0), main: { usd: 0, tokens: tokenCount(0), models: {} }, bySubagent: {}, sessionModel: 'gpt-6.2-sol' } })
    expect(attributeCosts({ sessions: [file], requests: [] }).files[0].model).toBe('gpt-6.2-sol')
  })

  it('prefers the model that used tokens in the window over the session model', () => {
    const used = session('s1', 1, 1, {}, { cost: { usd: 1, tokens: tokenCount(40), main: { usd: 1, tokens: tokenCount(40), models: { 'claude-opus-5-5': { tokens: tokenCount(40), usd: 1 } } }, bySubagent: {}, sessionModel: 'claude-sonnet-5-5' } })
    expect(attributeCosts({ sessions: [used], requests: [] }).models.run).toBe('claude-opus-5-5')
  })

  it('gives null efforts when no session carries one, also when the attribution is unavailable', () => {
    const s1 = session('s1', 10, 4, { a: sub(6, '2026-11-26T04:00:00.000Z', '2026-11-26T04:02:00.000Z', OUT('c1')) })
    const out = attributeCosts({ sessions: [s1], requests: [judge('c1', ['A'])] })
    expect(out.requests[0].effort).toBe(null)
    expect(out.efforts).toEqual({ run: null, hand: null, fix: {} })
    const missing = { id: 's1', role: 'run', fixCaseId: null, found: false, cost: null }
    expect(attributeCosts({ sessions: [missing], requests: [judge('c1', ['A'])] })).toMatchObject({ efforts: { run: null, hand: null, fix: {} }, requests: [{ effort: null }] })
  })

  it('does not mutate its input', () => {
    const s = session('s1', 1, 1, {})
    const frozen = Object.freeze({ sessions: Object.freeze([s]), requests: Object.freeze([]) })
    expect(() => attributeCosts(frozen)).not.toThrow()
  })
})
