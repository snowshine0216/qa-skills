// A defect-verify cost_report.json run (SPEC-verify-areview-cost §3 rule 3, §4.8): its report names
// its steps and times them, but its tokens and USD come from the usage the split gives the run, so a
// report whose window also holds another run's usage never counts that usage twice. Pure.
import { describe, expect, it } from 'vitest'
import { splitSession } from '../../../lib/metrics/sessionSplit.mjs'
import { buildRunCost } from '../../../lib/readers/usage/runCostCore.mjs'
import { RUN_COST_CONFIG } from '../../../lib/readers/usage/runCostConfig.mjs'
import { reconcileRunCost } from '../../../lib/readers/usage/runCostReconcile.mjs'
import { RATES, entry, run, t, traceStep } from './runCostFixtures.mjs'

const A = 'defect-verify/BCIN-1/r1'
const B = 'defect-verify/BCIN-2/r2'
const tok = (input) => ({ input, output: 0, cacheRead: 0, cacheCreation: 0 })

// What defect-verify writes: every line in the run's window, whoever else's window holds it too.
const reportOf = (usd, steps) => ({
  steps: steps.map(([name, wallMs, gateWaitMs]) => ({ name, status: 'ok', open: false, wallMs, gateWaitMs, tokens: tok(usd * 1e6), byModel: {}, usd })),
  totals: { wallMs: 700, gateWaitMs: 50, tokens: tok(usd * 1e6), usd, unpricedModels: [] },
  meta: { sessionId: 's1' },
})

const build = (over) => buildRunCost({
  runtime: 'claude', sessionId: 's1', main: [], subagents: [], runs: [], stepSources: {}, transcriptFound: true,
  config: RUN_COST_CONFIG, rates: RATES, now: t(600), readAt: t(600), reportedUsd: null, ...over,
})

describe('cost-report runs whose windows overlap (one $4 line in both)', () => {
  // A never ended: its window stays open up to now and holds B's whole window.
  const out = build({
    runs: [run(A, 0, null), run(B, 10, 20)],
    main: [entry(15, { input: 4_000_000 })],
    stepSources: {
      [A]: { costReport: reportOf(4, [['verdict', 300, 0]]), traceSteps: [traceStep('verdict', 0, 30)] },
      [B]: { costReport: reportOf(4, [['verdict', 400, 50]]), traceSteps: [traceStep('verdict', 10, 20)] },
    },
  })
  const [rowA, rowB] = out.rows

  it('the session is priced at $4 and reconciles', () => {
    expect(out.session.pricedTotal.usd).toBe(4)
    expect(reconcileRunCost(out).ok).toBe(true)
    expect(out.session.reconciled).toBe(true)
  })
  it('each run total is the usage the split gave it ($0: the line is shared), not the report total', () => {
    expect(rowA.facts.totals).toMatchObject({ usd: 0, usdSource: 'priced' })
    expect(rowB.facts.totals).toMatchObject({ usd: 0, usdSource: 'priced', tokens: tok(0) })
    expect(out.session.shared).toMatchObject({ usd: 4, runs: [A, B] })
  })
  it('the report still names the steps and gives their status, wall and gate-wait times', () => {
    expect(rowB.facts.stepsFrom).toBe('cost-report')
    expect(rowB.facts.steps.find((s) => s.name === 'verdict')).toMatchObject({ status: 'ok', wallMs: 400, gateWaitMs: 50, usd: 0 })
    expect(rowB.facts.totals).toMatchObject({ wallMs: 700, gateWaitMs: 50 })
  })
  it('RTT verify pays the session once: $4, not report + report + shared', () => {
    const own = new Set(['defect-verify'])
    expect(splitSession({ runRows: out.rows, own, owned: own }).costUsd).toBe(4)
  })
})

describe('a cost-report run alone in its session', () => {
  it('its own usage goes to the report\'s steps by the trace windows, and the run total is that usage', () => {
    const out = build({
      runs: [run(A, 0, 60)], main: [entry(5), entry(25), entry(70)],
      stepSources: { [A]: { costReport: reportOf(9, [['read-ticket', 100, 0], ['verdict', 200, 0]]), traceSteps: [traceStep('read-ticket', 0, 10), traceStep('verdict', 20, 30)] } },
    })
    const [row] = out.rows
    expect(row.facts.steps.map((s) => [s.name, s.usd, s.wallMs])).toEqual([['read-ticket', 1, 100], ['verdict', 1, 200]])
    expect(row.facts.totals).toMatchObject({ usd: 2, wallMs: 700, gateWaitMs: 50 })
    expect(reconcileRunCost(out).ok).toBe(true)
  })
  it('the session reported total is the run total when the run is wholly the session', () => {
    const out = build({
      runs: [run(A, 0, 60)], main: [entry(5)], reportedUsd: 1.25,
      stepSources: { [A]: { costReport: reportOf(9, [['verdict', 100, 0]]), traceSteps: [traceStep('verdict', 0, 10)] } },
    })
    expect(out.rows[0].facts.totals).toMatchObject({ usd: 1.25, usdSource: 'reported', pricedUsd: 1 })
  })
})
