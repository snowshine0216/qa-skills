// cost.total:<function> / time.active-total:<function> read task-metric records only (SPEC-records-only). Pure.
// Since T37 every function with skill keys sums its records (taskTotals.mjs, taskCostAdopted.test.mjs). T41 removed
// the session rule (a session-usage row and its run-cost rows split across functions): those rows are retired, and
// a stored one pays no function. Formal verification has no skill keys, so its totals are NO_SKILL_KEYS.
import { describe, expect, it } from 'vitest'
import { TOTAL_IDS, TOTAL_METRICS } from '../../lib/metrics/totals.mjs'
import { catalogEntry } from '../../lib/metrics/catalog.mjs'
import { sessionRow } from './costFixtures.mjs'
import { attempt, step, tm } from './taskMetricFixtures.mjs'

const DATE = '2026-11-21'
const HAND_A = 'qa-test-plan/BCIN-1/20261121T0100Z-lib'
const FIX = 'qa-wdio-fix-jobs/20261121T0500Z-fix'
const ctx = { sources: new Map([['taskmetrics', { status: 'ok' }]]) }

const runCost = (sid, runDir, skill, usd) => ({
  id: `run-cost:claude:${sid}:${runDir}`, lane: 'run-cost', date: DATE, project: null, view: null, job: null, model: null,
  facts: { skill, runDir, runKey: runDir, sessionId: sid, stepsFrom: 'trace', steps: [], totals: { usd, usdSource: 'priced', aiMs: 1000 }, session: null },
  source: { kind: 'usage-run-cost', ref: 'test', hash: null, readAt: `${DATE}T00:00:00Z` }, corrections: [], verdictOverride: null,
})
const sessionRows = [
  sessionRow('x1', [], { costUsd: 7.2, runs: [{ skill: 'qa-test-plan', runDir: HAND_A }, { skill: 'qa-wdio-fix-jobs', runDir: FIX }], date: DATE }),
  runCost('x1', HAND_A, 'qa-test-plan', 3),
  runCost('x1', FIX, 'qa-wdio-fix-jobs', 2.5),
]
const record = (skill, type, runId, usd) => tm(`${type}:${runId}`, { skill, type, runId, agentVerdict: null, date: DATE, attempts: [attempt(1, 'session', usd)] })

describe('function totals from records', () => {
  it('a session row and its run-cost rows pay no function', () => {
    expect(TOTAL_METRICS['cost.total:new-feature-test'](sessionRows, ctx)).toMatchObject({ state: 'unavailable', reason: 'NO_TASK_METRICS' })
    expect(TOTAL_METRICS['time.active-total:automation-fix'](sessionRows, ctx)).toMatchObject({ state: 'unavailable', reason: 'NO_TASK_METRICS' })
  })

  it('the fix run\'s record belongs to Automation fix and the plan run\'s to New feature test', () => {
    const withRecords = [...sessionRows, record('qa-test-plan', 'plan_round', 'BCIN-1', 3), record('qa-wdio-fix-jobs', 'wdio_fix_run', '20261121T0500Z-fix', 2.5)]
    expect(TOTAL_METRICS['cost.total:new-feature-test'](withRecords, ctx)).toMatchObject({ value: 3 })
    expect(TOTAL_METRICS['cost.total:automation-fix'](withRecords, ctx)).toMatchObject({ value: 2.5 })
    expect(TOTAL_METRICS['cost.total:automation-fix'](withRecords, ctx)).not.toHaveProperty('sharedAcross')
  })

  it('formal-verification has no skill keys: unavailable with NO_SKILL_KEYS, whatever the rows', () => {
    const rows = [...sessionRows, record('qa-test-plan', 'plan_round', 'BCIN-1', 3)]
    expect(TOTAL_METRICS['cost.total:formal-verification'](rows, ctx)).toMatchObject({ state: 'unavailable', reason: 'NO_SKILL_KEYS', value: null })
    expect(TOTAL_METRICS['time.active-total:formal-verification'](rows, ctx)).toMatchObject({ state: 'unavailable', reason: 'NO_SKILL_KEYS', value: null })
  })

  // T43B (owner decision 1): AI time is the steps' ai_seconds; the elapsed sum is the wall time (wallMs).
  it('time.active-total is the known step AI time with TIME_COVERAGE k/n; wallMs is the elapsed sum', () => {
    const timed = (runId, seconds, ai) => tm(`plan_round:${runId}`, { skill: 'qa-test-plan', type: 'plan_round', runId, agentVerdict: null, date: DATE,
      attempts: [attempt(1, 'session', 1, seconds)], steps: [step('sources', { ai })] })
    const rows = [timed('BCIN-1', 500, 120), timed('BCIN-2', 300, null)]
    expect(TOTAL_METRICS['time.active-total:new-feature-test'](rows, ctx)).toMatchObject({
      state: 'partial', value: 120_000, wallMs: 800_000, k: 1, n: 2, reasons: ['TIME_COVERAGE:1/2'],
    })
  })

  it('no record with step AI time: TIME_NOT_REPORTED, with the wall time still carried', () => {
    const rows = [record('qa-test-plan', 'plan_round', 'BCIN-1', 3)]
    expect(TOTAL_METRICS['time.active-total:new-feature-test'](rows, ctx)).toMatchObject({ state: 'unavailable', reason: 'TIME_NOT_REPORTED', value: null, wallMs: 10_000, k: 0, n: 1 })
  })

  it('the total titles name records and AI time, never sessions (T43B)', () => {
    expect(catalogEntry('cost.total:new-feature-test').title).toBe('new-feature-test: USD of its task-metric records')
    expect(catalogEntry('time.active-total:new-feature-test').title).toBe('new-feature-test: AI time of its task-metric records (step ai_seconds)')
  })

  it('every function but Feature delivery has a cost and a time total', () => {
    expect(TOTAL_IDS).toEqual(['automation-review', 'automation-fix', 'defect-verify', 'new-feature-test', 'formal-verification']
      .flatMap((fn) => [`cost.total:${fn}`, `time.active-total:${fn}`]))
  })
})
