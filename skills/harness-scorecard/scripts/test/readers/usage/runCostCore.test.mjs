import { describe, expect, it } from 'vitest'
import { buildRunCost } from '../../../lib/readers/usage/runCostCore.mjs'
import { RUN_COST_CONFIG } from '../../../lib/readers/usage/runCostConfig.mjs'
import { validateRow } from '../../../lib/ledger/schema.mjs'
import { RATES, entry, run, t, traceStep } from './runCostFixtures.mjs'

const READ_AT = '2026-11-21T00:00:00.000Z'
const A = 'defect-verify/BCIN-1/r1'
const B = 'defect-verify/BCIN-2/r2'

const build = (over) => buildRunCost({
  runtime: 'claude', sessionId: 's1', main: [], subagents: [], runs: [], stepSources: {}, transcriptFound: true,
  config: RUN_COST_CONFIG, rates: RATES, now: t(600), readAt: READ_AT, reportedUsd: null, ...over,
})
const stepOf = (row, name) => row.facts.steps.find((s) => s.name === name)
const usdOf = (row, name) => stepOf(row, name)?.usd

describe('buildRunCost: one run with a trace', () => {
  const out = build({
    runs: [run(A, 0, 60)],
    main: [entry(5), entry(25), entry(45), entry(90)],
    stepSources: { [A]: { traceSteps: [traceStep('read-ticket', 0, 10), traceStep('verdict', 20, 30)] } },
  })
  const [row] = out.rows

  it('emits one valid run-cost row keyed by runtime, session and run folder', () => {
    expect(out.rows).toHaveLength(1)
    expect(row).toMatchObject({
      id: `run-cost:claude:s1:${A}`, lane: 'run-cost', date: '2026-11-20', model: null,
      source: { kind: 'usage-run-cost', ref: `output/${A}/trace.jsonl`, hash: null, readAt: READ_AT },
      facts: { skill: 'defect-verify', runDir: A, sessionId: 's1', window: { start: t(0), end: t(60) }, stepsFrom: 'trace', sharedWith: [] },
    })
    expect(validateRow(row)).toEqual({ ok: true, errors: [] })
  })

  it('puts main-thread usage in the step whose window holds it, the rest of the run in (between steps)', () => {
    expect(row.facts.steps.map((s) => [s.name, s.usd, s.usdSource])).toEqual([
      ['read-ticket', 1, 'priced'], ['verdict', 1, 'priced'], ['(between steps)', 1, 'priced'],
    ])
    expect(stepOf(row, 'read-ticket')).toMatchObject({ status: 'ok', wallMs: 600_000, gateWaitMs: 0, subagents: [], byModel: { m: { usd: 1 } } })
  })

  it('totals the run and lists usage outside every run window as rest of session', () => {
    expect(row.facts.totals).toMatchObject({ usd: 3, usdSource: 'priced', unpricedModels: [], wallMs: 1_800_000, gateWaitMs: 0 })
    expect(row.facts.totals.tokens.input).toBe(3_000_000)
    expect(out.session).toMatchObject({ pricedTotal: { usd: 4 }, restOfSession: { usd: 1 }, shared: { usd: 0, runs: [] } })
    expect(row.facts.session).toEqual(out.session)
  })
})

describe('buildRunCost: reported USD', () => {
  const traced = { [A]: { traceSteps: [traceStep('verdict', 0, 60)] } }

  it('uses the session reported total when the session is wholly this run', () => {
    const [row] = build({ runs: [run(A, 0, 60)], main: [entry(5), entry(6)], stepSources: traced, reportedUsd: 2.5 }).rows
    expect(row.facts.totals).toMatchObject({ usd: 2.5, usdSource: 'reported', pricedUsd: 2 })
    expect(stepOf(row, 'verdict').usdSource).toBe('priced')
  })

  it('stays priced when the session has rest of session', () => {
    const [row] = build({ runs: [run(A, 0, 60)], main: [entry(5), entry(70)], stepSources: traced, reportedUsd: 2.5 }).rows
    expect(row.facts.totals).toMatchObject({ usd: 1, usdSource: 'priced' })
  })
})

describe('buildRunCost: subagents', () => {
  const runs = [run(A, 0, 60), run(B, 100, 160)]
  const stepSources = {
    [A]: { traceSteps: [traceStep('read-ticket', 0, 10), traceStep('browser-confirm', 20, 40)] },
    [B]: { traceSteps: [traceStep('read-ticket', 100, 110)] },
  }
  const sub = (id, firstMin, namedRuns, agentType = 'general-purpose') =>
    ({ id, agentType, namedRuns, firstTs: t(firstMin), usage: [entry(firstMin), entry(firstMin + 1)] })

  it('a subagent naming a run folder belongs to that run and its browser-confirm step, wherever it starts', () => {
    const out = build({ runs, stepSources, subagents: [sub('a1', 105, [A])] })
    const rowA = out.rows.find((r) => r.facts.runDir === A)
    expect(stepOf(rowA, 'browser-confirm')).toMatchObject({ usd: 2, subagents: ['a1'] })
    expect(out.rows.find((r) => r.facts.runDir === B).facts.totals.usd).toBe(0)
  })

  it('an unnamed subagent goes to the run whose window holds its first line, by time inside the run', () => {
    const out = build({ runs, stepSources, subagents: [sub('a2', 5, [])] })
    expect(usdOf(out.rows[0], 'read-ticket')).toBe(2)
  })

  it('an unnamed subagent starting outside every window is rest of session', () => {
    const out = build({ runs, stepSources, subagents: [sub('a3', 70, [])] })
    expect(out.session.restOfSession.usd).toBe(2)
    expect(out.rows.map((r) => r.facts.totals.usd)).toEqual([0, 0])
  })

  it('a subagent naming two run folders is shared by them, counted once', () => {
    const out = build({ runs, stepSources, subagents: [sub('a4', 5, [A, B])] })
    expect(out.session.shared).toMatchObject({ usd: 2, runs: [A, B] })
    expect(stepOf(out.rows[0], '(shared)')).toMatchObject({ usd: 2, subagents: ['a4'], sharedWith: [B] })
    expect(out.rows.map((r) => r.facts.totals.usd)).toEqual([0, 0])
  })

  it('a named run with no step records lists its subagent usage as not recorded', () => {
    const C = 'defect-verify/BCIN-3/r3'
    const out = build({ runs: [...runs, run(C, 200, 260)], stepSources, subagents: [sub('a5', 205, [C])] })
    expect(out.rows.find((r) => r.facts.runDir === C).facts.stepsFrom).toBe('none')
    expect(out.session.notRecorded).toMatchObject({ usd: 2, runs: [C] })
  })

  it('a subagent of a configured agentType goes to that type step', () => {
    const config = { 'automation-review': { traceFile: 'trace/trace.jsonl', agentTypeSteps: { 'automation-review-judge': 'judge' }, gateSteps: [] } }
    const R = 'automation-review/p/run1'
    const out = build({
      config, runs: [run(R, 0, 60, 'automation-review')],
      stepSources: { [R]: { traceSteps: [traceStep('judge', 0, 10), traceStep('synth', 10, 20)] } },
      subagents: [sub('j1', 15, [], 'automation-review-judge')],
    })
    expect(usdOf(out.rows[0], 'judge')).toBe(2)
    expect(out.rows[0].source.ref).toBe(`output/${R}/trace/trace.jsonl`)
  })
})

describe('buildRunCost: overlapping run windows', () => {
  const out = build({
    runs: [run(A, 0, 30), run(B, 20, 50)],
    main: [entry(10), entry(25), entry(40)],
    stepSources: { [A]: { traceSteps: [traceStep('read-ticket', 0, 30)] }, [B]: { traceSteps: [traceStep('read-ticket', 20, 50)] } },
  })
  const [rowA, rowB] = out.rows

  it('names the overlapping runs and shows the overlap as a (shared) step on each', () => {
    expect(rowA.facts.sharedWith).toEqual([B])
    expect(rowB.facts.sharedWith).toEqual([A])
    expect(stepOf(rowA, '(shared)')).toMatchObject({ usd: 1, shared: true, sharedWith: [B] })
    expect(stepOf(rowB, '(shared)')).toMatchObject({ usd: 1, shared: true, sharedWith: [A] })
  })

  it('never counts the overlap in a run total; the session lists it once', () => {
    expect(rowA.facts.totals.usd).toBe(1)
    expect(rowB.facts.totals.usd).toBe(1)
    expect(out.session.shared).toMatchObject({ usd: 1, runs: [A, B] })
    expect(out.session.pricedTotal.usd).toBe(3)
  })
})

describe('buildRunCost: step sources', () => {
  const report = {
    steps: [{ name: 'verdict', status: 'ok', open: false, wallMs: 5, gateWaitMs: 0, tokens: { input: 7, output: 0, cacheRead: 0, cacheCreation: 0 }, byModel: {}, usd: 0.5 }],
    totals: { wallMs: 5, gateWaitMs: 0, tokens: { input: 7, output: 0, cacheRead: 0, cacheCreation: 0 }, usd: 0.5, unpricedModels: [] },
    meta: { sessionId: 's1' },
  }

  it('takes cost_report.json step names and times; the usage is the run\'s own, priced from the session', () => {
    const [row] = build({ runs: [run(A, 0, 60)], main: [entry(5)], stepSources: { [A]: { costReport: report, traceSteps: [] } } }).rows
    expect(row.facts.stepsFrom).toBe('cost-report')
    expect(row.source.ref).toBe(`output/${A}/cost_report.json`)
    expect(row.facts.steps.map((s) => [s.name, s.status, s.wallMs, s.usd, s.usdSource])).toEqual([['verdict', 'ok', 5, 0, 'priced'], ['(between steps)', 'between', 0, 1, 'priced']])
    expect(row.facts.totals).toMatchObject({ wallMs: 5, gateWaitMs: 0, usd: 1, usdSource: 'priced', unpricedModels: [] })
  })

  it('ignores a cost report written for another session and falls back to the trace', () => {
    const other = { ...report, meta: { sessionId: 's9' } }
    const [row] = build({ runs: [run(A, 0, 60)], main: [entry(5)], stepSources: { [A]: { costReport: other, traceSteps: [traceStep('verdict', 0, 60)] } } }).rows
    expect(row.facts.stepsFrom).toBe('trace')
  })

  it('a run with no report and no trace reads STEPS_NOT_RECORDED; its usage is listed as not recorded', () => {
    const out = build({ runs: [run(A, 0, 60)], main: [entry(5)], stepSources: { [A]: {} } })
    expect(out.rows[0].facts).toMatchObject({ stepsFrom: 'none', steps: [], totals: null, reason: 'STEPS_NOT_RECORDED' })
    expect(out.rows[0].source.ref).toBe(`output/${A}`)
    expect(out.session.notRecorded).toMatchObject({ usd: 1, runs: [A] })
  })

  it('a trace with no transcript is not split (unknown is never 0)', () => {
    const out = build({ transcriptFound: false, runs: [run(A, 0, 60)], stepSources: { [A]: { traceSteps: [traceStep('verdict', 0, 60)] } } })
    expect(out.rows[0].facts).toMatchObject({ stepsFrom: 'none', totals: null, reason: 'NO_TRANSCRIPT' })
    expect(out.session.pricedTotal).toEqual({ tokens: null, usd: null })
  })

  it('an unpriced model nulls the USD it is in and is named', () => {
    const [row] = build({ runs: [run(A, 0, 60)], main: [entry(5, { model: 'x' })], stepSources: { [A]: { traceSteps: [traceStep('verdict', 0, 60)] } } }).rows
    expect(stepOf(row, 'verdict')).toMatchObject({ usd: null, usdSource: null })
    expect(row.facts.totals).toMatchObject({ usd: null, usdSource: null, unpricedModels: ['x'] })
  })

  it('merges two stamps of one run into one window and counts an open window up to now', () => {
    const out = build({ runs: [run(A, 0, 30), run(A, 40, null)], main: [entry(500)], stepSources: { [A]: { traceSteps: [] } } })
    expect(out.rows).toHaveLength(1)
    expect(out.rows[0].facts.window).toEqual({ start: t(0), end: null })
    expect(usdOf(out.rows[0], '(between steps)')).toBe(1)
  })
})
