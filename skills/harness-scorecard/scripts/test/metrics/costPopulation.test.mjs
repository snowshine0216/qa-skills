// Who is in a skill's cost population (costPopulation.mjs): the per-skill view of a row's sessions,
// spend on runs with no success unit, and runs counted as stamped run folders.
import { describe, expect, it } from 'vitest'
import { METRIC_FUNCTIONS } from '../../lib/metrics/index.mjs'
import { COST_SOURCES, TOKENS, covered, fixRow, notCovered, pipelineRow, run1, sessionRow } from './costFixtures.mjs'
import { attempt, tm } from './taskMetricFixtures.mjs'

const ctx = { sources: new Map([...COST_SOURCES, ...['areview-summary', 'areview-hand', 'taskmetrics'].map((id) => [id, { status: 'ok' }])]), asOf: '2026-11-30' }
const run = (id, rows) => METRIC_FUNCTIONS[id](rows, ctx)
const C = (sid) => `session-usage:claude:${sid}`
const X = (sid) => `session-usage:codex:${sid}`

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

  it('a session that stamped this skill and another is still on the row for this skill: the row is not covered', () => {
    const a = fixRow('A', { usage: notCovered([C('x')]) })
    const x = sessionRow('x', [a.id], { cls: 'shared-cross-skill', runs: [{ skill: 'qa-wdio-author', runDir: 'qa-wdio-author/r' }, { skill: 'qa-wdio-fix-jobs', runDir: 'qa-wdio-fix-jobs/r' }] })
    expect(run('cost.coverage:fixdirect', [a, x])).toMatchObject({ k: 0, n: 1 })
  })
})

describe('spend on a run with no success unit counts (spec §5.3)', () => {
  const finding = (runName, id, verdict) => ({
    ...fixRow(id), id: `run-finding:BCIN-3:${runName}:${id}`, lane: 'run-finding', date: '2026-11-17',
    facts: { kind: 'finding', verdict, usage: covered([C(`q-${runName}`)]) },
  })
  const runDir = (name) => `qa-test-run/BCIN-3/runs/${name}`
  const f1 = finding('r1', '1', 'real')
  const f2 = finding('r1', '2', 'false-alarm')
  const q1 = sessionRow('q-r1', [f1.id, f2.id], { costUsd: 3, runs: run1('qa-test-run', runDir('r1')), date: '2026-11-17' })
  const noFindings = (sid, name, extra = {}) => sessionRow(sid, [], { cls: 'unmatched', runs: run1('qa-test-run', runDir(name)), date: '2026-11-17', ...extra })

  it('a qa-test-run session whose run had no findings adds its USD with 0 successes, and one more run', () => {
    const rows = [f1, f2, q1, noFindings('q-r2', 'r2', { costUsd: 5 })]
    expect(run('cost.per-success:run', rows)).toMatchObject({ state: 'ok', value: 8, spendUsd: 8, successes: 1, runs: 2, sessions: 2 })
    expect(run('cost.per-run:run', rows)).toMatchObject({ state: 'ok', value: 4, spendUsd: 8, runs: 2 })
  })

  it('a no-unit session before RECEIPTS_SINCE, of another skill, or naming no run is not spend', () => {
    const rows = [
      f1, f2, q1,
      noFindings('q-r0', 'r0', { costUsd: 7, date: '2026-11-15' }),
      sessionRow('p1', [], { cls: 'unmatched', costUsd: 11, runs: run1('qa-test-plan', 'qa-test-plan/BCIN-2'), date: '2026-11-17' }),
      sessionRow('n1', [], { cls: 'unmatched', costUsd: 13, date: '2026-11-17' }),
    ]
    expect(run('cost.per-success:run', rows)).toMatchObject({ value: 3, spendUsd: 3, runs: 1, sessions: 1, notes: { sessionsLeftOut: { beforeReceipts: 1 } } })
  })

  it('a no-unit session is left out while its run has a pending unit', () => {
    const f3 = finding('r3', '3', null)
    const rows = [f1, f2, q1, f3, sessionRow('q-r3', [f3.id], { costUsd: 20, runs: run1('qa-test-run', runDir('r3')), date: '2026-11-17' }), noFindings('q-r3b', 'r3', { costUsd: 9 })]
    expect(run('cost.per-success:run', rows)).toMatchObject({ value: 3, spendUsd: 3, notes: { sessionsLeftOut: { pending: 2 } } })
  })
})

describe('cost.per-run divides by distinct stamped runs, not run rows', () => {
  it('two sessions on one run folder are one run', () => {
    const a = fixRow('A', { usage: covered([C('s1'), C('s2')]) })
    const b = fixRow('B', { outcome: 'refailed', usage: covered([C('s1'), C('s2')]) })
    const runs = run1('qa-wdio-fix-jobs', 'qa-wdio-fix-jobs/run-a')
    const rows = [a, b, sessionRow('s1', [a.id, b.id], { costUsd: 2, runs }), sessionRow('s2', [a.id, b.id], { costUsd: 4, runs })]
    expect(run('cost.per-run:fixdirect', rows)).toMatchObject({ state: 'ok', value: 6, spendUsd: 6, runs: 1, sessions: 2 })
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
