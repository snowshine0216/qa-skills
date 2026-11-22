// AI active time per run and step (Fix-E): transcript active intervals are bucketed exactly like
// usage (same run windows, same subagent ownership, same steps), so a run's aiMs never holds the
// idle part of its window. wallMs stays its own field. Pure.
import { describe, expect, it } from 'vitest'
import { buildRunCost } from '../../../lib/readers/usage/runCostCore.mjs'
import { RUN_COST_CONFIG } from '../../../lib/readers/usage/runCostConfig.mjs'
import { RATES, entry, run, t, traceStep } from './runCostFixtures.mjs'

const A = 'defect-verify/BCIN-1/r1'
const B = 'defect-verify/BCIN-2/r2'
const C = 'defect-verify/BCIN-3/r3'
const span = (min, ms) => ({ ts: t(min), ms })

const build = (over) => buildRunCost({
  runtime: 'claude', sessionId: 's1', main: [], mainIntervals: [], subagents: [], runs: [], stepSources: {}, transcriptFound: true,
  config: RUN_COST_CONFIG, rates: RATES, now: t(600), readAt: t(600), reportedUsd: null, ...over,
})
const stepOf = (row, name) => row.facts.steps.find((s) => s.name === name)

describe('aiMs: one run with a trace', () => {
  const out = build({
    runs: [run(A, 0, 60)],
    main: [entry(5)],
    mainIntervals: [span(5, 60_000), span(25, 30_000), span(45, 10_000), span(90, 99_000)],
    stepSources: { [A]: { traceSteps: [traceStep('read-ticket', 0, 10), traceStep('verdict', 20, 30)] } },
  })
  const [row] = out.rows

  it('puts each interval in the step whose window holds its end; the rest of the run in (between steps)', () => {
    expect(row.facts.steps.map((s) => [s.name, s.aiMs])).toEqual([['read-ticket', 60_000], ['verdict', 30_000], ['(between steps)', 10_000]])
  })

  it('totals the run\'s active time apart from its wall time', () => {
    expect(row.facts.totals).toMatchObject({ aiMs: 100_000, wallMs: 1_800_000 })
  })

  it('lists active time outside every run window as rest of session; the parts add up to the session', () => {
    expect(out.session.restOfSession.aiMs).toBe(99_000)
    expect(out.session.pricedTotal.aiMs).toBe(199_000)
  })
})

describe('aiMs: subagents and overlaps', () => {
  const stepSources = {
    [A]: { traceSteps: [traceStep('read-ticket', 0, 10), traceStep('browser-confirm', 20, 40)] },
    [B]: { traceSteps: [traceStep('read-ticket', 100, 110)] },
  }
  const sub = (id, firstMin, namedRuns, intervals) => ({ id, agentType: 'general-purpose', namedRuns, firstTs: t(firstMin), usage: [entry(firstMin)], intervals })

  it('a subagent\'s intervals go where its usage goes: the run it names, wherever they fall', () => {
    const out = build({ runs: [run(A, 0, 60), run(B, 100, 160)], stepSources, subagents: [sub('a1', 105, [A], [span(105, 4000), span(300, 6000)])] })
    expect(stepOf(out.rows[0], 'browser-confirm').aiMs).toBe(10_000)
    expect(out.rows[1].facts.totals.aiMs).toBe(0)
  })

  it('a shared interval is a (shared) step on each run, never in a run total, listed once per session', () => {
    const out = build({
      runs: [run(A, 0, 30), run(B, 20, 50)], mainIntervals: [span(10, 1000), span(25, 2000), span(40, 3000)],
      stepSources: { [A]: { traceSteps: [traceStep('read-ticket', 0, 30)] }, [B]: { traceSteps: [traceStep('read-ticket', 20, 50)] } },
    })
    expect(out.rows.map((r) => [stepOf(r, '(shared)')?.aiMs, r.facts.totals.aiMs])).toEqual([[2000, 1000], [2000, 3000]])
    expect(out.session.shared).toMatchObject({ aiMs: 2000, groups: [{ id: `${A} + ${B}`, aiMs: 2000 }] })
  })

  it('a run with no step records lists its active time as not recorded, per run', () => {
    const out = build({ runs: [run(C, 200, 260)], mainIntervals: [span(205, 5000)], stepSources: { [C]: {} } })
    expect(out.session.notRecorded).toMatchObject({ aiMs: 5000, byRun: [{ id: C, aiMs: 5000 }] })
  })
})

describe('aiMs: cost-report runs', () => {
  it('a cost report\'s steps take the split\'s active time', () => {
    const report = {
      steps: [{ name: 'verdict', status: 'ok', wallMs: 5, gateWaitMs: 0, tokens: { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 }, byModel: {}, usd: 0 }],
      totals: { wallMs: 5, gateWaitMs: 0 }, meta: { sessionId: 's1' },
    }
    const [row] = build({ runs: [run(A, 0, 60)], mainIntervals: [span(5, 7000)], stepSources: { [A]: { costReport: report, traceSteps: [traceStep('verdict', 0, 60)] } } }).rows
    expect(stepOf(row, 'verdict').aiMs).toBe(7000)
    expect(row.facts.totals).toMatchObject({ aiMs: 7000, wallMs: 5 })
  })
})
