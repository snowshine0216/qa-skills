// overlayLedgerCost over a real builder record (qa-test-run buildTestRunRecord, no transcript) and every run the
// chooser picks from the real ledger rows: each output validates, and its cost is the run's ledger cost.
import { describe, expect, it } from 'vitest'
import { validateTaskMetrics } from '../../../../../lib/task-metrics/validate.mjs'
import { buildTestRunRecord } from '../../../../qa-test-run/scripts/lib/metrics/record.mjs'
import { chooseCosts } from '../../lib/backfill/choose.mjs'
import { overlayLedgerCost } from '../../lib/backfill/overlay.mjs'
import { groupRuns } from '../../lib/backfill/runs.mjs'
import { indexUsageRows } from '../../lib/backfill/usageIndex.mjs'
import { LEDGER_ROWS, stampsOf } from './fixtures/ledgerFixture.mjs'

const baseRecord = (sessions, state = 'finished') => buildTestRunRecord({
  runId: 'r1', jiraKey: 'BCVE-1', harnessVersion: '1.2.0', recordedAt: '2026-11-20T00:00:00.000Z', effort: null, evidence: [],
  facts: { state }, sessions: sessions.map((s) => ({ ...s, usage: null })),
})

const attempt = (n, usd, extra = {}) => ({
  runtime: 'claude', sessionId: `s${n}`, startedAt: `2026-11-18T0${n}:00:00.000Z`, endedAt: `2026-11-18T0${n}:30:00.000Z`,
  usd, tokens: 1000 * n, model: 'claude-opus-5-5', from: `session-usage:claude:s${n}`, shared: null, ...extra,
})

const runOf = (attempts, extra = {}) => ({ skill: 'qa-test-run', runDir: 'qa-test-run/BCVE-1/runs/r1', source: 'session', attempts, steps: null, sharedTaskIds: [], ...extra })

describe('overlayLedgerCost', () => {
  it('makes one backfill attempt per session, sums cost and elapsed, one (not recorded) step, harness unknown', () => {
    const run = runOf([attempt(1, 2.5), attempt(2, 1.25)])
    const out = overlayLedgerCost(baseRecord(run.attempts), run)
    expect(validateTaskMetrics(out)).toEqual([])
    expect(out.attempts.map((a) => [a.n, a.llm_cost_usd, a.cost_source, a.elapsed_seconds, a.model])).toEqual([
      [1, 2.5, 'backfill', 1800, 'claude-opus-5-5'], [2, 1.25, 'backfill', 1800, 'claude-opus-5-5'],
    ])
    expect([out.llm_cost_usd, out.llm_cost_source, out.elapsed_seconds, out.harness_version, out.model]).toEqual([3.75, 'backfill', 3600, 'unknown', 'claude-opus-5-5'])
    expect(out.steps).toEqual([{ name: '(not recorded)', group: 'unrecorded', llm_cost_usd: 3.75, tokens: 3000, ai_seconds: null, wall_seconds: null, machine_seconds: null }])
    expect(out.context).toMatchObject({ backfill_from: 'session-usage:claude:s1;session-usage:claude:s2', backfill_source: 'session', session_count: 2, jira_key: 'BCVE-1' })
  })

  it('keeps the builder attempt kind and outcome when they line up with the sessions', () => {
    const run = runOf([attempt(1, 1), attempt(2, 1)])
    const out = overlayLedgerCost(baseRecord(run.attempts, 'paused'), run)
    expect(out.attempts.map((a) => [a.kind, a.outcome])).toEqual([['session', 'stopped'], ['session', 'paused']])
  })

  it('uses run-cost steps converted to the record schema when the run is traced', () => {
    const steps = [{ name: 'sources', status: 'ok', usd: 1, tokens: 10, aiMs: 1000, wallMs: 2000 }, { name: 'owner-review', status: 'ok', usd: 0.5, tokens: 5, aiMs: 0, wallMs: 0 }]
    const run = runOf([attempt(1, 1.5, { from: 'run-cost:claude:s1:qa-test-run/BCVE-1/runs/r1' })], { source: 'run-cost', steps })
    const out = overlayLedgerCost(baseRecord(run.attempts), run)
    expect(validateTaskMetrics(out)).toEqual([])
    expect(out.steps.map((s) => [s.name, s.group, s.llm_cost_usd])).toEqual([['sources', 'agent', 1], ['owner-review', 'gate', 0.5]])
  })

  it('adds the unexplained rest of a traced run as a (not recorded) step so the steps sum to the cost', () => {
    const steps = [{ name: 'sources', status: 'ok', usd: 1, tokens: 10, aiMs: null, wallMs: null }]
    const run = runOf([attempt(1, 1.5)], { source: 'run-cost', steps })
    const out = overlayLedgerCost(baseRecord(run.attempts), run)
    expect(validateTaskMetrics(out)).toEqual([])
    expect(out.steps.map((s) => [s.name, s.llm_cost_usd])).toEqual([['sources', 1], ['(not recorded)', 0.5]])
  })

  it('is unavailable when a session has no usd, keeping tokens in the step and naming the shared unit', () => {
    const run = runOf([attempt(1, null, { tokens: 777, shared: 'shared_session:codex:s1' })], { source: 'unavailable', sharedTaskIds: ['shared_session:codex:s1'] })
    const out = overlayLedgerCost(baseRecord(run.attempts), run)
    expect(validateTaskMetrics(out)).toEqual([])
    expect([out.llm_cost_usd, out.llm_cost_source, out.attempts[0].cost_source, out.steps[0].tokens, out.steps[0].llm_cost_usd]).toEqual([null, 'unavailable', 'unavailable', 777, null])
    expect(out.context.shared_sessions).toBe('shared_session:codex:s1')
  })

  it('does not mutate the builder record', () => {
    const base = baseRecord([attempt(1, 1)])
    const copy = structuredClone(base)
    overlayLedgerCost(base, runOf([attempt(1, 1)]))
    expect(base).toEqual(copy)
  })

  it('validates for every run the chooser picks from the real ledger rows, at the run ledger cost', () => {
    const { runs } = chooseCosts({ runs: groupRuns(stampsOf(LEDGER_ROWS)), usage: indexUsageRows(LEDGER_ROWS) })
    const outs = runs.map((run) => ({ run, out: overlayLedgerCost(baseRecord(run.attempts), run) }))
    expect(outs.flatMap(({ run, out }) => validateTaskMetrics(out).map((e) => `${run.runDir}: ${e}`))).toEqual([])
    outs.filter(({ run }) => run.attempts.every((a) => a.usd !== null)).forEach(({ run, out }) => {
      expect(out.llm_cost_usd).toBeCloseTo(run.attempts.reduce((a, b) => a + b.usd, 0), 9)
    })
  })
})
