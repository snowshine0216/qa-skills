// Per-skill cost columns for sessions with run-cost rows (Fix-E; the skill here is qa-test-plan: RTT verify and
// automation-review are adopted skills that read task metrics, SPEC D6): a skill's spend, tokens and AI time
// are its runs' totals plus the parts wholly its own (metrics/sessionSplit.mjs), never the whole
// session, so the skill row and the function Spend agree. Sessions with no run-cost row keep their
// session totals. Pure: real ledger-shaped rows in, metric results out.
import { describe, expect, it } from 'vitest'
import { computeOne } from '../../lib/metrics/compute.mjs'
import { COST_SOURCES, TOKENS, run1, sessionRow } from './costFixtures.mjs'

const source = { kind: 'test', ref: 'test', hash: null, readAt: '2026-11-21T00:00:00Z' }
const receipts = [...COST_SOURCES.keys(), 'jira'].map((sourceId) => ({ sourceId, status: 'ok', startedAt: '2026-11-21T00:00:00Z', finishedAt: '2026-11-21T00:00:01Z', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null }))
const run = (id, rows) => computeOne(id, rows, { receipts, asOf: '2026-11-30' })

const R1 = 'qa-test-plan/BCIN-1/20261121T0100Z-claude'
const R2 = 'qa-test-plan/BCIN-2/20261121T0200Z-claude'
const verify = (key) => ({ id: `plan-scenario:${key}:plan`, lane: 'plan-scenario', date: '2026-11-21', project: 'BCIN', view: null, job: null, model: null, source, facts: { kind: 'plan', status: 'approved', key }, corrections: [], verdictOverride: null })
const timed = (row, activeMs) => ({ ...row, facts: { ...row.facts, activeMs } })

const summary = {
  transcriptFound: true, reconciled: true, pricedTotal: { usd: 63.15, tokens: TOKENS(9000, 0, 0, 0), aiMs: 9000 },
  restOfSession: { usd: 14.63, tokens: TOKENS(4000, 0, 0, 0), aiMs: 4000 },
  shared: { usd: 0, tokens: TOKENS(0, 0, 0, 0), aiMs: 0, runs: [], groups: [] },
  notRecorded: { usd: 0, tokens: TOKENS(0, 0, 0, 0), aiMs: 0, runs: [], byRun: [] },
}
const runCost = (runDir, usd, input, aiMs) => ({
  id: `run-cost:claude:s1:${runDir}`, lane: 'run-cost', date: '2026-11-21', project: null, view: null, job: null, model: null, source,
  facts: {
    skill: 'qa-test-plan', runDir, runKey: runDir, sessionId: 's1', window: { start: '2026-11-21T01:00:00Z', end: null }, stepsFrom: 'trace', steps: [],
    totals: { usd, usdSource: 'priced', wallMs: 99_000_000, aiMs, gateWaitMs: 0, tokens: TOKENS(input, 0, 0, 0), unpricedModels: [] }, sharedWith: [], session: summary,
  },
  corrections: [], verdictOverride: null,
})

const runs = [{ skill: 'qa-test-plan', runDir: R1 }, { skill: 'qa-test-plan', runDir: R2 }]
const session = timed(sessionRow('s1', ['plan-scenario:BCIN-1:plan', 'plan-scenario:BCIN-2:plan'], { costUsd: 63.15, tokens: TOKENS(9000, 0, 0, 0), runs, date: '2026-11-21' }), 9000)
const rows = [verify('BCIN-1'), verify('BCIN-2'), session, runCost(R1, 30, 3000, 3000), runCost(R2, 18.52, 2000, 2000)]

describe('qa-test-plan (a skill whose runs are split): the skill row and the Spend agree', () => {
  it('spend is the runs\' totals, never the whole session; it equals cost.total:new-feature-test', () => {
    const perRun = run('cost.per-run:plan', rows)
    expect(perRun).toMatchObject({ state: 'ok', runs: 2, sessions: 1 })
    expect(perRun.spendUsd).toBeCloseTo(48.52)
    expect(run('cost.per-success:plan', rows).spendUsd).toBeCloseTo(run('cost.total:new-feature-test', rows).value)
  })

  it('tokens and AI time follow the runs too; AI time equals time.active-total:new-feature-test', () => {
    expect(run('tokens.per-success:plan', rows)).toMatchObject({ tokens: 5000, successes: 2 })
    expect(run('time.active-per-run:plan', rows)).toMatchObject({ activeMs: 5000, value: 2500 })
    expect(run('time.active-total:new-feature-test', rows).value).toBe(5000)
  })

  it('a split session is labelled priced in the skill notes when its runs are priced', () => {
    expect(run('cost.per-run:plan', rows).notes.pricedSessions).toBe(1)
  })
})

describe('sessions with no run-cost row are unchanged', () => {
  it('spend is the session total', () => {
    const plain = [verify('BCIN-3'), sessionRow('s2', ['plan-scenario:BCIN-3:plan'], { costUsd: 7, runs: run1('qa-test-plan', 'qa-test-plan/BCIN-3/r1'), date: '2026-11-21' })]
    expect(run('cost.per-run:plan', plain)).toMatchObject({ state: 'ok', spendUsd: 7, runs: 1 })
  })
})
