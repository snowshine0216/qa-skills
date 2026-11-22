// AI active time per run and step (Fix-E): transcript active intervals are bucketed exactly like
// usage (same run windows, same subagent ownership, same steps), so a run's aiMs never holds the
// idle part of its window. wallMs stays its own field. Pure.
import { describe, expect, it } from 'vitest'
import { parseActiveIntervals } from '../../../../../../lib/run-trace/usage/activeIntervals.mjs'
import { readClaudeUsage } from '../../../lib/readers/usage/claude.mjs'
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

// A session whose cost-state reports its whole active time (one process): API time is the model
// time of its responses, tool time the tool_use → tool_result spans, so Σ run aiMs + the session's
// parts equals totalAPIDuration + totalToolDuration. On 67 real single-process sessions the
// transcript time ran at a median 0.97 of the reported figure (p10 0.85, p90 1.02): reported API
// time also counts calls that write no transcript line. Resumed sessions report only their last
// process (D9), so there the transcript time is the larger, complete one.
describe('aiMs against a whole-session cost-state', () => {
  const at = (min) => t(min)
  const lines = [
    JSON.stringify({ type: 'user', timestamp: at(0), message: { content: 'go' } }),
    JSON.stringify({ type: 'assistant', timestamp: at(2), message: { id: 'a', content: [{ type: 'tool_use', id: 'u1', name: 'Bash' }] } }),
    JSON.stringify({ type: 'user', timestamp: at(5), message: { content: [{ type: 'tool_result', tool_use_id: 'u1' }] } }),
    JSON.stringify({ type: 'assistant', timestamp: at(6), message: { id: 'b', content: [{ type: 'text', text: 'done' }] } }),
    JSON.stringify({ type: 'user', timestamp: at(30), message: { content: 'thanks, one more' } }),
    JSON.stringify({ type: 'assistant', timestamp: at(31), message: { id: 'c', content: [{ type: 'text', text: 'ok' }] } }),
    JSON.stringify({ type: 'cost-state', totalCostUSD: 1, totalAPIDuration: 4 * 60_000, totalToolDuration: 3 * 60_000, modelUsage: {} }),
  ]

  it('Σ run aiMs + rest of session = the reported active time', () => {
    const reported = readClaudeUsage({ sessionId: 's1', lines, readAt: t(600) }).activeMs
    const out = build({ runs: [run(A, 0, 10)], mainIntervals: parseActiveIntervals(lines), stepSources: { [A]: { traceSteps: [traceStep('verdict', 0, 10)] } } })
    const runs = out.rows.reduce((sum, r) => sum + r.facts.totals.aiMs, 0)
    expect(runs).toBe(6 * 60_000)
    expect(runs + out.session.restOfSession.aiMs + out.session.shared.aiMs + out.session.notRecorded.aiMs).toBe(reported)
    expect(out.session.pricedTotal.aiMs).toBe(reported)
  })
})
