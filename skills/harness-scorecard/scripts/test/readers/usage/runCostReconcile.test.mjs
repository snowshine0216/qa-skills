import { describe, expect, it } from 'vitest'
import { buildRunCost } from '../../../lib/readers/usage/runCostCore.mjs'
import { RUN_COST_CONFIG } from '../../../lib/readers/usage/runCostConfig.mjs'
import { reconcileRunCost } from '../../../lib/readers/usage/runCostReconcile.mjs'
import { RATES, entry, run, t, traceStep } from './runCostFixtures.mjs'

const A = 'defect-verify/BCIN-1/r1'
const B = 'defect-verify/BCIN-2/r2'
const C = 'defect-verify/BCIN-3/r3'

const build = (over) => buildRunCost({
  runtime: 'claude', sessionId: 's1', main: [], subagents: [], transcriptFound: true, config: RUN_COST_CONFIG,
  rates: RATES, now: t(600), readAt: t(600), ...over,
})

describe('reconcileRunCost', () => {
  it('Σ run totals + shared once + not recorded + rest of session = the priced session total', () => {
    const out = build({
      runs: [run(A, 0, 30), run(B, 20, 50), run(C, 60, 80)],
      main: [entry(10), entry(25), entry(40), entry(70), entry(100)],
      subagents: [{ id: 'g1', agentType: 'general-purpose', namedRuns: [A], firstTs: t(200), usage: [entry(200)] }],
      stepSources: { [A]: { traceSteps: [traceStep('read-ticket', 0, 30)] }, [B]: { traceSteps: [] }, [C]: {} },
    })
    const check = reconcileRunCost(out)
    expect(check).toMatchObject({ ok: true, usd: { runs: 3, shared: 1, notRecorded: 1, rest: 1, total: 6, ok: true }, tokens: { ok: true } })
    expect(check.tokens.total.input).toBe(6_000_000)
  })

  it('uses the priced figure of a run whose total is the reported one', () => {
    const out = build({ runs: [run(A, 0, 30)], main: [entry(5)], stepSources: { [A]: { traceSteps: [] } }, reportedUsd: 9 })
    expect(out.rows[0].facts.totals.usd).toBe(9)
    expect(reconcileRunCost(out)).toMatchObject({ ok: true, usd: { runs: 1, total: 1 } })
  })

  it('a cost report\'s own totals never enter it: the run\'s usage comes from the session', () => {
    const tokens = { input: 5, output: 0, cacheRead: 0, cacheCreation: 0 }
    const report = { steps: [], totals: { tokens, usd: 4, unpricedModels: [] }, meta: { sessionId: 's1' } }
    const out = build({ runs: [run(A, 0, 30)], main: [entry(5)], stepSources: { [A]: { costReport: report } } })
    expect(reconcileRunCost(out)).toMatchObject({ ok: true, usd: { runs: 1, total: 1, ok: true }, tokens: { ok: true } })
    expect(out.session.reconciled).toBe(true)
  })

  it('flags run totals that do not add up to the priced session total', () => {
    const out = build({ runs: [run(A, 0, 30)], main: [entry(5)], stepSources: { [A]: { traceSteps: [] } } })
    const tokens = { input: 5, output: 0, cacheRead: 0, cacheCreation: 0 }
    const off = { ...out, rows: out.rows.map((r) => ({ ...r, facts: { ...r.facts, totals: { ...r.facts.totals, tokens, usd: 4 } } })) }
    expect(reconcileRunCost(off)).toMatchObject({ ok: false, usd: { runs: 4, total: 1, ok: false }, tokens: { ok: false } })
  })

  it('an unpriced model leaves USD unknown (null), never 0, while tokens still reconcile', () => {
    const out = build({ runs: [run(A, 0, 30)], main: [entry(5, { model: 'x' }), entry(50)], stepSources: { [A]: { traceSteps: [] } } })
    expect(reconcileRunCost(out)).toMatchObject({ ok: true, usd: { runs: null, total: null, ok: null }, tokens: { ok: true } })
  })
})
