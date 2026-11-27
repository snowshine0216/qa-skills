import { describe, it, expect } from 'vitest'
import { costRow } from '../../run-trace/usage/usageCost.mjs'
import { LLM_RATE_AUTHORITY } from '../../run-trace/metrics/rateAuthority.mjs'
import { BETWEEN_STEPS, partitionByWindows, stepsOf } from '../ownCost.mjs'

const T = (s) => `2026-11-26T${s}.000Z`
const ms = (s) => Date.parse(T(s))
const OPUS = 'claude-opus-5-5'
const entry = (s, input, model = OPUS) => ({ ts: T(s), model, input, output: 0, cacheRead: 0, cacheCreation: 0, cacheCreation5m: 0, cacheCreation1h: 0 })
const usd = (entries) => costRow(entries, LLM_RATE_AUTHORITY).usd

describe('partitionByWindows', () => {
  const owners = [
    { id: 'A', windows: [{ start: ms('10:00:00'), end: ms('10:30:00') }] },
    { id: 'B', windows: [{ start: ms('10:10:00'), end: ms('10:20:00') }] },
  ]
  it('gives each entry to the owner whose containing window opened last; the rest is outside', () => {
    const { byOwner, rest } = partitionByWindows([entry('10:05:00', 1), entry('10:15:00', 2), entry('10:25:00', 3), entry('10:45:00', 4)], owners)
    expect(byOwner.A.map((e) => e.input)).toEqual([1, 3])
    expect(byOwner.B.map((e) => e.input)).toEqual([2])
    expect(rest.map((e) => e.input)).toEqual([4])
  })
  it('never counts an entry twice or drops one (random windows)', () => {
    const rnd = ((seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647))(42)
    for (let round = 0; round < 50; round += 1) {
      const base = ms('10:00:00')
      const owners2 = ['A', 'B', 'C'].map((id) => ({ id, windows: Array.from({ length: 3 }, () => { const s = base + rnd() * 3600e3; return { start: s, end: s + rnd() * 900e3 } }) }))
      const entries = Array.from({ length: 40 }, (_, i) => ({ ...entry('10:00:00', i), ts: new Date(base + rnd() * 4000e3).toISOString() }))
      const { byOwner, rest } = partitionByWindows(entries, owners2)
      const all = [...Object.values(byOwner).flat(), ...rest].map((e) => e.input).sort((a, b) => a - b)
      expect(all).toEqual(entries.map((e) => e.input))
    }
  })
})

describe('stepsOf', () => {
  const stages = [
    { name: 'sources', start: ms('10:00:00'), end: ms('10:10:00'), group: 'agent' },
    { name: 'draft', start: ms('10:10:00'), end: ms('10:30:00'), group: 'agent', phase: 'Draft' },
    { name: 'owner-review', start: ms('10:30:00'), end: ms('11:00:00'), group: 'gate', status: 'ok' },
    { name: 'draft', start: ms('11:00:00'), end: ms('11:10:00'), group: 'agent', phase: 'Draft' },
  ]
  const main = [entry('10:05:00', 1000), entry('10:20:00', 2000), entry('11:05:00', 500), entry('11:30:00', 4000)]
  const subagents = [{ stage: 'draft', usage: [entry('10:25:00', 3000)] }, { stage: null, usage: [entry('10:26:00', 100)] }]
  const active = { main: [{ ts: T('10:05:00'), ms: 60_000 }, { ts: T('10:20:00'), ms: 120_000 }], subagents: [[{ ts: T('10:25:00'), ms: 30_000 }], []] }

  it('one step per stage name in first-seen order, reopened windows merged, plus (between steps)', () => {
    const steps = stepsOf({ usage: { main, subagents }, stageWindows: stages, active })
    expect(steps.map((s) => [s.name, s.group])).toEqual([['sources', 'agent'], ['draft', 'agent'], ['owner-review', 'gate'], [BETWEEN_STEPS, 'unrecorded']])
    expect(steps[1]).toMatchObject({ phase: 'Draft', wall_seconds: 1800, ai_seconds: 150, tokens: 5500 })
    expect(steps[1].llm_cost_usd).toBeCloseTo(usd([main[1], main[2], subagents[0].usage[0]]), 12)
    expect(steps[2]).toMatchObject({ status: 'ok', llm_cost_usd: 0, tokens: 0, wall_seconds: 1800, ai_seconds: 0 })
    expect(steps[3]).toMatchObject({ wall_seconds: null, tokens: 4100 })
    expect(steps.every((s) => s.machine_seconds === null)).toBe(true)
  })

  it('the step costs add up to the whole usage, so a record can carry them', () => {
    const steps = stepsOf({ usage: { main, subagents }, stageWindows: stages })
    const total = usd([...main, ...subagents.flatMap((s) => s.usage)])
    expect(steps.reduce((sum, s) => sum + s.llm_cost_usd, 0)).toBeCloseTo(total, 12)
    expect(steps[1].ai_seconds).toBeNull()
  })

  it('an unpriced model makes that step\'s cost null, and no usage outside stages means no (between steps)', () => {
    const steps = stepsOf({ usage: { main: [entry('10:05:00', 10, 'mystery-model')], subagents: [] }, stageWindows: stages.slice(0, 1) })
    expect(steps).toEqual([{ name: 'sources', group: 'agent', llm_cost_usd: null, tokens: 10, ai_seconds: null, wall_seconds: 600, machine_seconds: null }])
  })

  describe('with api requests (auto-mode A6)', () => {
    const req = (s, effort, model = OPUS) => ({ ts: T(s), model, effort })
    const requests = {
      main: [req('10:01:00', 'high'), req('10:02:00', 'medium'), req('10:03:00', 'high'), req('10:15:00', null), req('11:30:00', 'low', 'claude-haiku-4-5')],
      subagents: [[req('10:25:00', 'medium'), req('10:26:00', 'medium')], [req('10:27:00', 'max')]],
    }
    it('each step gets the most-used model and effort of the requests in its window, subagents on their stage', () => {
      const steps = stepsOf({ usage: { main, subagents }, stageWindows: stages, requests })
      expect(steps.map((s) => [s.name, s.model, s.effort])).toEqual([
        ['sources', OPUS, 'high'], ['draft', OPUS, 'medium'], ['owner-review', null, null], [BETWEEN_STEPS, 'claude-haiku-4-5', 'low'],
      ])
    })
    it('requests do not change the cost or tokens', () => {
      const plain = stepsOf({ usage: { main, subagents }, stageWindows: stages })
      const withReq = stepsOf({ usage: { main, subagents }, stageWindows: stages, requests })
      expect(withReq.map(({ model: _m, effort: _e, ...rest }) => rest)).toEqual(plain)
    })
    it('a (between steps) row exists only for usage, never for stray requests alone', () => {
      const steps = stepsOf({ usage: { main: [entry('10:05:00', 10)], subagents: [] }, stageWindows: stages.slice(0, 1), requests: { main: [req('12:00:00', 'high')], subagents: [] } })
      expect(steps.map((s) => s.name)).toEqual(['sources'])
      expect(steps[0]).toMatchObject({ model: null, effort: null })
    })
  })
})
