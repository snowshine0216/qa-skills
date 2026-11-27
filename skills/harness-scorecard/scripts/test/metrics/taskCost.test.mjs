// Who pays a skill's cost (taskCost.mjs; costPopulation.mjs before T37): the per-skill share of a record,
// spend on runs with no success unit, and runs counted as distinct run ids.
import { describe, expect, it } from 'vitest'
import { METRIC_FUNCTIONS } from '../../lib/metrics/index.mjs'
import { COST_SOURCES, fixRow, pipelineRow, run1, sessionRow } from './costFixtures.mjs'
import { attempt, tm } from './taskMetricFixtures.mjs'

const ctx = { sources: new Map([...COST_SOURCES, ...['areview-summary', 'areview-hand', 'taskmetrics'].map((id) => [id, { status: 'ok' }])]), asOf: '2026-11-30' }
const run = (id, rows) => METRIC_FUNCTIONS[id](rows, ctx)
const record = (skill, type, runId, usd, extra = {}) => tm(`${type}:${runId}:${extra.round ?? 1}`, { skill, type, runId, view: null, job: null, pipeline: null, agentVerdict: null, date: '2026-11-17', costUsd: usd })

describe('per-skill view: one record shared by the review and the hand check (adopted skill, SPEC D6)', () => {
  // A triage record whose attempts are a judge (review) and a hand check (hand): each function pays only its own attempts.
  const rec = (key, tcId, hand) => tm(key, { tcId, attempts: [attempt(1, 'judge', 2, 10), ...(hand ? [attempt(2, 'hand', 3, 30)] : [])] })
  const p1 = pipelineRow('TC1_01', { triage: 'possible-prod', hand: 'product' })
  const p2 = pipelineRow('TC2_01', { triage: 'script', hand: 'inconclusive' })
  const rows = [p1, p2, rec('a', 'TC1_01', true), rec('b', 'TC2_01', false)]

  it('hand-check cost counts only the hand attempts', () => {
    expect(run('cost.per-run:areviewhand', rows)).toMatchObject({ state: 'ok', value: 3, spendUsd: 3, runs: 1 })
  })

  it('review cost counts only the attempts that are not hand attempts', () => {
    expect(run('cost.per-run:areview', rows)).toMatchObject({ state: 'ok', value: 4, spendUsd: 4, runs: 1 })
    expect(run('tokens.per-success:areview', rows)).toMatchObject({ state: 'unavailable', reason: 'TOKENS_NOT_REPORTED' })
  })

})

describe('spend on a run with no success unit counts (spec §5.3)', () => {
  const finding = (runName, id, verdict) => ({
    ...fixRow(id), id: `run-finding:BCIN-3:${runName}:${id}`, lane: 'run-finding', date: '2026-11-17', facts: { kind: 'finding', verdict },
  })
  const f1 = finding('r1', '1', 'real')
  const f2 = finding('r1', '2', 'false-alarm')
  const r1 = record('qa-test-run', 'test_run', 'r1', 3)

  it('a qa-test-run record whose run had no findings adds its USD with 0 successes, and one more run', () => {
    const rows = [f1, f2, r1, record('qa-test-run', 'test_run', 'r2', 5)]
    expect(run('cost.per-success:run', rows)).toMatchObject({ state: 'ok', value: 8, spendUsd: 8, successes: 1, runs: 2 })
    expect(run('cost.per-run:run', rows)).toMatchObject({ state: 'ok', value: 4, spendUsd: 8, runs: 2 })
  })

  it('another skill\'s record and a session are not spend', () => {
    const rows = [f1, f2, r1, record('qa-test-plan', 'plan_round', 'BCIN-2', 11),
      sessionRow('n1', [], { cls: 'unmatched', costUsd: 13, runs: run1('qa-test-run', 'qa-test-run/BCIN-3/runs/r9'), date: '2026-11-17' })]
    expect(run('cost.per-success:run', rows)).toMatchObject({ value: 3, spendUsd: 3, runs: 1 })
  })
})

describe('cost.per-run divides by distinct run ids, not records or run rows', () => {
  it('two round records of one run folder are one run', () => {
    const a = fixRow('A')
    const b = fixRow('B', { outcome: 'refailed' })
    const rows = [a, b, record('qa-wdio-fix-jobs', 'wdio_fix_run', 'run-a', 2, { round: 1 }), record('qa-wdio-fix-jobs', 'wdio_fix_run', 'run-a', 4, { round: 2 })]
    expect(run('cost.per-run:fixdirect', rows)).toMatchObject({ state: 'ok', value: 6, spendUsd: 6, runs: 1 })
    expect(run('cost.per-success:fixdirect', rows)).toMatchObject({ value: 6, successes: 1, runs: 1 })
  })
})

describe('legacy skill names in carried-forward session rows', () => {
  const verifyCtx = { sources: new Map([...COST_SOURCES, ['jira', { status: 'ok' }]]), asOf: '2026-11-30' }
  const source = { kind: 'test', ref: 'test', hash: null, readAt: '2026-11-16T00:00:00Z' }
  const verify = { id: 'verify:BCIN-152', lane: 'verify', date: '2026-11-17', project: 'BCIN', view: null, job: null, model: null, source, facts: { label: 'pass', eligible: true }, corrections: [], verdictOverride: null }

  // SPEC D6: defect-verify (and its old name rtt-verify) is adopted, so a stored session row pays nothing for it.
  it('a session row whose run says rtt-verify pays no verify spend: the cost reads task-metric records only', () => {
    const session = sessionRow('s1', [verify.id], { costUsd: 2, runs: run1('rtt-verify', 'rtt-verify/BCIN-152/20261117T0200Z-claude'), date: '2026-11-17' })
    expect(METRIC_FUNCTIONS['cost.per-success:verify']([verify, session], verifyCtx)).toMatchObject({ state: 'unavailable', reason: 'NO_TASK_METRICS' })
    const record = tm('BCIN-152', { skill: 'defect-verify', type: 'defect_verification', costUsd: 2, date: '2026-11-17' })
    expect(METRIC_FUNCTIONS['cost.per-success:verify']([verify, session, record], verifyCtx)).toMatchObject({ state: 'ok', value: 2, spendUsd: 2 })
  })
})
