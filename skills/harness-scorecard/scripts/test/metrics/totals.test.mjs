// cost.total:<function> / time.active-total:<function> from run-cost rows (SPEC-verify-areview-cost
// §3 rule 2, §4.8): a session with run-cost rows pays each function only its runs' totals (and the
// "(shared)" and "not recorded" parts when every run they cover is that function's); usage outside
// every run window is never spend and is listed as outsideRunWindows. Pure.
// Since T37 every function with skill keys reads task metrics (taskTotals.mjs, taskCostAdopted.test.mjs); the
// session rule stays for a function with none (Formal verification). It is tested here on a fake config whose
// function borrows formal-verification's id (the only total id with no task source) and qa-test-plan's key.
import { describe, expect, it } from 'vitest'
import { TOTAL_METRICS, totalMetricFor } from '../../lib/metrics/totals.mjs'
import { sessionRow } from './costFixtures.mjs'
import { attempt, tm } from './taskMetricFixtures.mjs'

const ctx = { sources: new Map([['usage', { status: 'ok' }]]) }
const DATE = '2026-11-21'
const HAND_A = 'qa-test-plan/BCIN-1/20261121T0100Z-lib#hand'
const HAND_B = 'qa-test-plan/BCIN-2/20261121T0300Z-lib#hand'
const FIX = 'qa-wdio-fix-jobs/20261121T0500Z-fix'

const session = (sid, runs, { costUsd = 10, activeMs = 9000 } = {}) => {
  const row = sessionRow(sid, [], { costUsd, runs: runs.map(([skill, runDir]) => ({ skill, runDir: runDir.split('#')[0] })), date: DATE })
  return { ...row, facts: { ...row.facts, activeMs } }
}
const part = (usd, runs = [], aiMs = 0) => ({ usd, tokens: { input: 1, output: 1, cacheRead: 0, cacheCreation: 0 }, aiMs, runs })
const summary = ({ rest = 0, shared = part(0), notRecorded = part(0), transcriptFound = true } = {}) => ({
  transcriptFound, pricedTotal: part(null), restOfSession: part(rest), shared, notRecorded, rateAsOf: '2026-11-22',
})
const runCost = (sid, runKey, skill, totals, sessionSummary) => ({
  id: `run-cost:claude:${sid}:${runKey}`, lane: 'run-cost', date: DATE, project: null, view: null, job: null, model: null,
  facts: {
    skill, runDir: runKey.split('#')[0], runKey, sessionId: sid, window: { start: `${DATE}T01:00:00Z`, end: null },
    stepsFrom: totals ? 'trace' : 'none', steps: [], totals, sharedWith: [], session: sessionSummary,
  },
  source: { kind: 'usage-run-cost', ref: 'test', hash: null, readAt: `${DATE}T00:00:00Z` }, corrections: [], verdictOverride: null,
})
// aiMs is the run's AI time; its wall time (whole window, idle included) is never active time.
const totals = (usd, aiMs) => ({ usd, usdSource: 'priced', wallMs: 99_000_000, aiMs, gateWaitMs: 0, tokens: null, unpricedModels: [] })

const PLAN_FN = Object.freeze({ id: 'formal-verification', skills: ['plan'] })
const planTotal = (metric) => totalMetricFor(metric, PLAN_FN, [PLAN_FN])

describe('a single-function session with run-cost rows', () => {
  const s = summary({ rest: 4, shared: part(1, [HAND_A, HAND_B]) })
  const rows = [
    session('s1', [['qa-test-plan', HAND_A], ['qa-test-plan', HAND_B]]),
    runCost('s1', HAND_A, 'qa-test-plan', totals(3, 1000), s),
    runCost('s1', HAND_B, 'qa-test-plan', totals(2, 500), s),
  ]

  it('pays Σ its runs + "(shared)" once, never the rest of the session, which is listed as outsideRunWindows', () => {
    const result = planTotal('cost.total')(rows, ctx)
    expect(result).toMatchObject({ state: 'ok', value: 6, k: 1, n: 1, sharedAcross: { sessions: 0, costUsd: 0 } })
    expect(result.notes.outsideRunWindows).toEqual({ sessions: 1, costUsd: 4 })
  })

  it('time.active-total is Σ its runs\' AI time', () => {
    expect(planTotal('time.active-total')(rows, ctx)).toMatchObject({ state: 'ok', value: 1500, n: 1 })
  })

  it('a run with no step records is paid from the session\'s "not recorded" part, its AI time too', () => {
    const nr = summary({ rest: 1, notRecorded: part(2, [HAND_A], 300) })
    const bare = [session('s2', [['qa-test-plan', HAND_A]]), runCost('s2', HAND_A, 'qa-test-plan', null, nr)]
    expect(planTotal('cost.total')(bare, ctx)).toMatchObject({ value: 2, k: 1, n: 1 })
    expect(planTotal('time.active-total')(bare, ctx)).toMatchObject({ state: 'ok', value: 300 })
  })

  it('a part collected before active time existed (no aiMs) leaves the time unknown, never 0', () => {
    const old = summary({ rest: 1, notRecorded: { usd: 2, tokens: null, runs: [HAND_A] } })
    const bare = [session('s2', [['qa-test-plan', HAND_A]]), runCost('s2', HAND_A, 'qa-test-plan', null, old)]
    expect(planTotal('time.active-total')(bare, ctx)).toMatchObject({ state: 'unavailable', reason: 'TIME_NOT_REPORTED', value: null })
  })

  it('no readable transcript: the whole-session rule still applies (its reported total)', () => {
    const none = summary({ transcriptFound: false })
    const unsplit = [session('s3', [['qa-test-plan', HAND_A]], { costUsd: 5 }), runCost('s3', HAND_A, 'qa-test-plan', null, none)]
    expect(planTotal('cost.total')(unsplit, ctx)).toMatchObject({ value: 5, n: 1 })
  })
})

describe('a session that spans functions (a plan run + a direct qa-wdio-fix-jobs fix)', () => {
  const s = summary({ rest: 1, shared: part(0.7, [HAND_A, FIX]) })
  const rows = [
    session('x1', [['qa-test-plan', HAND_A], ['qa-wdio-fix-jobs', FIX]]),
    runCost('x1', HAND_A, 'qa-test-plan', totals(3, 1000), s),
    runCost('x1', FIX, 'qa-wdio-fix-jobs', totals(2.5, 800), s),
  ]
  // A fake config with two functions, both with formal-verification's id (no task source) for the catalog.
  const review = { id: 'formal-verification', skills: ['plan'] }
  const fix = { id: 'formal-verification', skills: ['fixdirect'] }
  const functions = [review, fix]

  it('each function gets its own runs; the "(shared)" part between them is listed, never counted; Σ = session total', () => {
    const a = totalMetricFor('cost.total', review, functions)(rows, ctx)
    const f = totalMetricFor('cost.total', fix, functions)(rows, ctx)
    expect(a).toMatchObject({ value: 3, n: 1, sharedAcross: { sessions: 1, costUsd: 0.7, sessionIds: ['session-usage:claude:x1'] } })
    expect(f).toMatchObject({ value: 2.5, n: 1, sharedAcross: { sessions: 1, costUsd: 0.7 } })
    expect(a.notes.outsideRunWindows).toEqual({ sessions: 1, costUsd: 1 })
    expect(a.value + f.value + a.sharedAcross.costUsd + a.notes.outsideRunWindows.costUsd).toBeCloseTo(7.2)
  })

  it('time follows the runs: each function its own runs\' AI time', () => {
    expect(totalMetricFor('time.active-total', review, functions)(rows, ctx)).toMatchObject({ value: 1000, n: 1 })
    expect(totalMetricFor('time.active-total', fix, functions)(rows, ctx)).toMatchObject({ value: 800, n: 1 })
  })

  // The Automation fix function (SPEC-verify-areview-cost §4.3) owns the direct fix run. Since T37 today's
  // functions read records: the session pays neither, the plan record pays New feature test, the fix record Automation fix.
  it('with today\'s functions the fix run\'s record belongs to Automation fix and the plan run\'s to New feature test', () => {
    const record = (skill, type, runId, usd) => tm(`${type}:${runId}`, { skill, type, runId, agentVerdict: null, date: DATE, attempts: [attempt(1, 'session', usd)] })
    const withRecords = [...rows, record('qa-test-plan', 'plan_round', 'BCIN-1', 3), record('qa-wdio-fix-jobs', 'wdio_fix_run', '20261121T0500Z-fix', 2.5)]
    const tmCtx = { sources: new Map([['taskmetrics', { status: 'ok' }]]) }
    expect(TOTAL_METRICS['cost.total:new-feature-test'](rows, tmCtx)).toMatchObject({ state: 'unavailable', reason: 'NO_TASK_METRICS' })
    expect(TOTAL_METRICS['cost.total:new-feature-test'](withRecords, tmCtx)).toMatchObject({ value: 3, sharedAcross: { sessions: 0, costUsd: 0 } })
    expect(TOTAL_METRICS['cost.total:automation-fix'](withRecords, tmCtx)).toMatchObject({ value: 2.5, sharedAcross: { sessions: 0, costUsd: 0 } })
  })
})
