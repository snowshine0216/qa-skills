import { describe, it, expect } from 'vitest'
import { rollupCost, BETWEEN_STEPS } from '../stepRollup.mjs'
import { LLM_RATE_AUTHORITY } from '../../metrics/rateAuthority.mjs'

const T = (hhmmss) => `2026-11-21T${hhmmss}.000Z`
const NOW = T('10:10:00')
const rates = LLM_RATE_AUTHORITY

const entry = (hhmmss, over = {}) => ({
  ts: T(hhmmss), model: 'claude-opus-5-5', input: 2, output: 853, cacheRead: 28261, cacheCreation: 43757, ...over,
})

const STEPS = [
  { name: 'read-ticket', openedAt: T('10:00:00'), closedAt: T('10:01:00'), status: 'done' },
  { name: 'approve-cases', openedAt: T('10:01:00'), closedAt: T('10:06:00'), status: 'done' },
  { name: 'browser-confirm', openedAt: T('10:06:00'), closedAt: null, status: 'open' },
]

const run = (over = {}) => rollupCost({
  steps: STEPS, main: { measured: true, usage: [] }, subagents: [], runDir: '/r', rates, now: NOW, ...over,
})
const row = (result, name) => result.steps.find((s) => s.name === name)
const ZERO = { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 }

describe('rollupCost time', () => {
  it('reports wall time per step and gate time as gateWaitMs', () => {
    const r = run()
    expect(row(r, 'read-ticket')).toMatchObject({ status: 'done', wallMs: 60_000, gateWaitMs: 0 })
    expect(row(r, 'approve-cases')).toMatchObject({ wallMs: 0, gateWaitMs: 300_000 })
  })

  it('uses now for an unclosed step and marks it open', () => {
    expect(row(run(), 'browser-confirm')).toMatchObject({ wallMs: 240_000, gateWaitMs: 0, open: true })
    expect(row(run(), 'read-ticket').open).toBe(false)
  })

  it('totals: run span minus gate wait, and gate wait summed', () => {
    expect(run().totals).toMatchObject({ wallMs: 300_000, gateWaitMs: 300_000 })
  })

  it('carries the rate table as_of', () => {
    expect(run().rateAsOf).toBe('2026-11-22')
  })
})

describe('rollupCost attribution by step window', () => {
  it('assigns main usage by ts and puts the rest in (between steps)', () => {
    const usage = [entry('10:00:30'), entry('10:03:00'), entry('10:08:00'), entry('09:59:00', { output: 1 })]
    const r = run({ main: { measured: true, usage } })
    expect(row(r, 'read-ticket').tokens.output).toBe(853)
    expect(row(r, 'approve-cases').tokens.output).toBe(853)
    expect(row(r, 'browser-confirm').tokens.output).toBe(853)
    expect(row(r, BETWEEN_STEPS).tokens.output).toBe(1)
    expect(r.totals.tokens.output).toBe(853 * 3 + 1)
  })

  it('drops usage outside the run window entirely (the session before start / after end is not this run)', () => {
    const usage = [entry('09:59:00', { output: 1 }), entry('10:00:30'), entry('10:08:00'), entry('10:09:30', { output: 7 })]
    const r = run({ main: { measured: true, usage }, runWindow: { startedAt: T('10:00:00'), endedAt: T('10:09:00') } })
    expect(row(r, BETWEEN_STEPS)).toBeUndefined()
    expect(r.totals.tokens.output).toBe(853 * 2)
  })

  it('an open run window ends at now', () => {
    const usage = [entry('10:08:00'), entry('10:11:00', { output: 7 })]
    const r = run({ main: { measured: true, usage }, runWindow: { startedAt: T('10:00:00'), endedAt: null } })
    expect(r.totals.tokens.output).toBe(853)
  })

  it('has no (between steps) row when every entry falls in a window', () => {
    const r = run({ main: { measured: true, usage: [entry('10:00:30')] } })
    expect(row(r, BETWEEN_STEPS)).toBeUndefined()
  })

  it('a step with no entries is measured zero, not null', () => {
    expect(row(run(), 'read-ticket')).toMatchObject({ tokens: ZERO, usd: 0, byModel: {} })
  })

  it('an entry on a shared boundary goes to the most recently opened step', () => {
    const r = run({ main: { measured: true, usage: [entry('10:01:00')] } })
    expect(row(r, 'approve-cases').tokens.output).toBe(853)
    expect(row(r, 'read-ticket').tokens.output).toBe(0)
  })

  it('overlapping batch windows: the inner (later opened) step wins inside it', () => {
    const steps = [
      { name: 'batch-dispatch', openedAt: T('10:00:00'), closedAt: T('10:30:00'), status: 'done' },
      { name: 'approve-cases', openedAt: T('10:10:00'), closedAt: T('10:20:00'), status: 'done' },
    ]
    const usage = [entry('10:05:00'), entry('10:15:00', { output: 10 }), entry('10:25:00')]
    const r = run({ steps, main: { measured: true, usage }, now: T('10:40:00') })
    expect(row(r, 'batch-dispatch').tokens.output).toBe(853 * 2)
    expect(row(r, 'approve-cases').tokens.output).toBe(10)
    expect(r.totals).toMatchObject({ wallMs: 30 * 60_000 - 10 * 60_000, gateWaitMs: 10 * 60_000 })
  })
})

describe('rollupCost subagents', () => {
  const sub = (namesThisRun, namesOtherRun, usage) => ({ namesThisRun, namesOtherRun, usage })

  it('an owned run counts its subagents plus main usage inside its own non-browser step windows', () => {
    const r = run({
      main: { measured: true, usage: [entry('10:00:10', { output: 1000 })] },
      subagents: [
        sub(true, false, [entry('10:00:20', { output: 7 })]),
        sub(false, false, [entry('10:00:30', { output: 100 })]),
        sub(false, true, [entry('10:00:40', { output: 200 })]),
      ],
    })
    expect(row(r, 'read-ticket').tokens.output).toBe(1007)
    expect(r.totals.tokens.output).toBe(1007)
  })

  it('an owned run drops main usage inside a browser-confirm window (that step is the subagent)', () => {
    const r = run({
      main: { measured: true, usage: [entry('10:07:00', { output: 1000 }), entry('10:03:00', { output: 3 })] },
      subagents: [sub(true, false, [entry('10:07:30', { output: 7 })])],
    })
    expect(row(r, 'browser-confirm').tokens.output).toBe(7)
    expect(row(r, 'approve-cases').tokens.output).toBe(3)
    expect(r.totals.tokens.output).toBe(10)
  })

  it('an owned run drops main usage outside its step windows (orchestration / other runs)', () => {
    const r = run({
      main: { measured: true, usage: [entry('09:59:00', { output: 1000 }), entry('10:00:30', { output: 3 })] },
      subagents: [sub(true, false, [entry('09:59:30', { output: 7 })])],
    })
    expect(row(r, 'read-ticket').tokens.output).toBe(3)
    expect(row(r, BETWEEN_STEPS).tokens.output).toBe(7)
    expect(r.totals.tokens.output).toBe(10)
  })

  it('without an owner: main plus subagents that name no run, by ts', () => {
    const r = run({
      main: { measured: true, usage: [entry('10:00:10', { output: 1000 })] },
      subagents: [
        sub(false, false, [entry('10:07:00', { output: 100 })]),
        sub(false, true, [entry('10:00:40', { output: 200 })]),
      ],
    })
    expect(row(r, 'read-ticket').tokens.output).toBe(1000)
    expect(row(r, 'browser-confirm').tokens.output).toBe(100)
    expect(r.totals.tokens.output).toBe(1100)
  })

  it('an owning subagent is measured even when the main log is not', () => {
    const r = run({
      main: { measured: false, reason: 'no session log' },
      subagents: [sub(true, false, [entry('10:00:20', { output: 7 })])],
    })
    expect(row(r, 'read-ticket').tokens.output).toBe(7)
    expect(row(r, 'read-ticket').notMeasured).toBeUndefined()
  })
})

describe('rollupCost not measured', () => {
  it('every step and the totals are null with the reason, never 0', () => {
    const r = run({
      main: { measured: false, reason: 'codex session: no log' },
      subagents: [{ namesThisRun: false, namesOtherRun: true, usage: [entry('10:00:20')] }],
    })
    r.steps.forEach((s) => {
      expect(s).toMatchObject({ tokens: null, usd: null, notMeasured: 'codex session: no log' })
    })
    expect(row(r, 'read-ticket').wallMs).toBe(60_000)
    expect(r.totals).toMatchObject({ tokens: null, usd: null, notMeasured: 'codex session: no log' })
  })
})

describe('rollupCost USD', () => {
  const million = (model, over = {}) => entry('10:00:30', {
    model, input: 1_000_000, output: 1_000_000, cacheRead: 1_000_000, cacheCreation: 1_000_000, ...over,
  })

  it('prices a Claude model id by family when no exact key exists', () => {
    const r = run({ main: { measured: true, usage: [million('claude-opus-4-1')] } })
    expect(row(r, 'read-ticket').usd).toBeCloseTo(15 + 75 + 1.5 + 18.75)
    expect(row(r, 'read-ticket').byModel['claude-opus-4-1'].usd).toBeCloseTo(110.25)
  })

  it('prices claude-opus-5-5 by its own row, not the opus family', () => {
    const r = run({ main: { measured: true, usage: [million('claude-opus-5-5')] } })
    expect(row(r, 'read-ticket').byModel['claude-opus-5-5'].usd).toBeCloseTo(4 + 20 + 0.2 + 5)
  })

  it('uses the exact or aliased key first', () => {
    const r = run({ main: { measured: true, usage: [million('sonnet'), million('claude-haiku-4-5')] } })
    expect(row(r, 'read-ticket').byModel.sonnet.usd).toBeCloseTo(3 + 15 + 0.3 + 3.75)
    expect(row(r, 'read-ticket').byModel['claude-haiku-4-5'].usd).toBeCloseTo(0.8 + 4 + 0.08 + 1)
  })

  it('an unknown model keeps its tokens; usd is null for it, its step and the totals', () => {
    const usage = [million('claude-opus-5-5'), million('mystery-model'), entry('10:07:00')]
    const r = run({ main: { measured: true, usage } })
    const rt = row(r, 'read-ticket')
    expect(rt.tokens.input).toBe(2_000_000)
    expect(rt.byModel['mystery-model']).toMatchObject({ usd: null, tokens: { input: 1_000_000 } })
    expect(rt.byModel['claude-opus-5-5'].usd).toBeCloseTo(29.2)
    expect(rt.usd).toBeNull()
    expect(row(r, 'browser-confirm').usd).toBeGreaterThan(0)
    expect(r.totals.usd).toBeNull()
    expect(r.totals.unpricedModels).toEqual(['mystery-model'])
    expect(r.totals.tokens.input).toBe(2_000_002)
  })

  it('does not bless a non-Claude id that merely contains a family word', () => {
    const r = run({ main: { measured: true, usage: [million('mystery-opus')] } })
    expect(row(r, 'read-ticket').usd).toBeNull()
  })

  it('totals usd sums priced steps', () => {
    const r = run({ main: { measured: true, usage: [million('claude-opus-5-5'), million('sonnet', { ts: T('10:08:00') })] } })
    expect(r.totals.usd).toBeCloseTo(29.2 + 22.05)
    expect(r.totals.unpricedModels).toEqual([])
  })
})

describe('rollupCost purity', () => {
  it('does not mutate its inputs', () => {
    const input = Object.freeze({
      steps: Object.freeze(STEPS.map((s) => Object.freeze({ ...s }))),
      main: Object.freeze({ measured: true, usage: Object.freeze([Object.freeze(entry('10:00:30'))]) }),
      subagents: Object.freeze([]),
      runDir: '/r',
      rates,
      now: NOW,
    })
    expect(() => rollupCost(input)).not.toThrow()
  })
})
