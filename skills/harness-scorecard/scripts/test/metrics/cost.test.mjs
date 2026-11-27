// Cost metrics (SPEC-stage-2-receipts §5, METRICS-CATALOG §3 "Cost per success").
import { describe, expect, it } from 'vitest'
import { METRIC_FUNCTIONS } from '../../lib/metrics/index.mjs'
import { CATALOG, catalogEntry } from '../../lib/metrics/catalog.mjs'
import { COST_SKILLS, RECEIPTS_SINCE } from '../../lib/metrics/costSkills.mjs'
import { traceOf } from '../../lib/metrics/trace.mjs'
import { COST_SOURCES, fixRow, pipelineRow } from './costFixtures.mjs'
import { attempt, tm } from './taskMetricFixtures.mjs'

const ctx = { sources: COST_SOURCES, asOf: '2026-11-30' }
const run = (id, rows, extra = {}) => METRIC_FUNCTIONS[id](rows, { ...ctx, ...extra })

describe('cost metric ids: one id per (metric, skill), `<metric>:<skill>`', () => {
  it('RECEIPTS_SINCE is the day the stamps shipped', () => {
    expect(RECEIPTS_SINCE).toBe('2026-11-16')
  })

  it('registers six cost and time metrics for each of the nine skills (spec §5.1, RTT verify, automation-review T21 and its file stage; the Grok bots removed, D6; the two fix origins, D8), with the success metric it reuses', () => {
    expect(COST_SKILLS.map((s) => [s.key, s.success])).toEqual([
      ['fixareview', 'fix.success'], ['fixdirect', 'fix.success'], ['plan', 'plan.approved'], ['author', 'author.merged'],
      ['run', 'run.detection.precision'], ['verify', 'verify.decided'],
      ['areview', 'areview.coverage'], ['areviewhand', 'areviewhand.conclusive'], ['areviewfile', null],
    ])
    expect(COST_SKILLS.slice(-3).map((s) => s.runSkill)).toEqual(['automation-review', 'automation-review-hand', 'automation-review-file'])
    const ids = CATALOG.filter((e) => e.id.includes(':') && !e.id.startsWith('cost.total') && !e.id.startsWith('time.active-total') && !e.id.startsWith('turnaround') && !e.id.startsWith('duration.')).map((e) => e.id)
    expect(ids).toHaveLength(54)
    expect(ids).toContain('cost.per-success:fixdirect')
    expect(ids).toContain('tokens.per-success:areviewhand')
    expect(ids).not.toContain('tokens.per-success:hand')
  })

  it('cost.coverage is a rate; the other three are ratios of sums; all need the taskmetrics source and the success sources (T37)', () => {
    expect(catalogEntry('cost.coverage:plan')).toMatchObject({ kind: 'rate', better: 'higher', stage: 2, requiredSources: ['qa-test-plan', 'taskmetrics'] })
    expect(catalogEntry('cost.per-success:fixdirect')).toMatchObject({ kind: 'ratio', better: 'lower', requiredSources: ['github', 'taskmetrics'], optionalSources: ['qa-wdio-fix-jobs', 'areview-fix'] })
    expect(catalogEntry('cost.per-run:fixdirect').dims).toContain('model')
  })
})

// T37: plan, run, author and fixdirect read task-metric rows (taskCostMetrics.mjs). A record pays its run in
// full; the session-population rules (pending, before receipts, shared across skills) are gone with the sessions.
const fixRecord = (key, costUsd, extra = {}) => tm(`wdio_fix:${key}`, { skill: 'qa-wdio-fix-jobs', type: 'wdio_fix_run', runId: key, view: null, job: null, pipeline: null, agentVerdict: null, date: '2026-11-16', costUsd, ...extra })

describe('cost.coverage', () => {
  const rows = [fixRow('A'), fixRow('B', { outcome: 'refailed' }), fixRow('C', { outcome: 'abandoned' }),
    fixRecord('run-a', 1), fixRecord('run-b', null, { attempts: [attempt(1, 'session', null)] }), fixRecord('run-c', null, { attempts: [attempt(1, 'session', null)] })]

  it('records with a known cost ÷ records, with a Wilson CI', () => {
    const result = run('cost.coverage:fixdirect', rows)
    expect(result).toMatchObject({ state: 'ok', k: 1, n: 3 })
    expect(result.value).toBeCloseTo(1 / 3)
    expect(result.ci).not.toBeNull()
  })

  it('without the taskmetrics source it is an error, never 0%', () => {
    const noTm = new Map([...COST_SOURCES].filter(([id]) => id !== 'taskmetrics'))
    expect(run('cost.coverage:fixdirect', rows, { sources: noTm })).toMatchObject({ state: 'error', reason: 'SOURCE_NOT_COLLECTED:taskmetrics', value: null })
  })
})

describe('cost.per-success / cost.per-run: spend per record, never per row', () => {
  const five = ['A', 'B', 'C', 'D', 'E'].map((tc, i) => fixRow(tc, { outcome: i < 2 ? 'green' : 'refailed' }))

  it('a record paying for a 5-row run is counted once: 10 USD, 2 successes, 1 run', () => {
    const rows = [...five, fixRecord('run-a', 10)]
    expect(run('cost.per-success:fixdirect', rows)).toMatchObject({
      state: 'ok', kind: 'ratio', value: 5, spendUsd: 10, successes: 2, runs: 1, coverage: 1, ci: null, k: null, n: null, unitCount: 1,
    })
    expect(run('cost.per-run:fixdirect', rows)).toMatchObject({ state: 'ok', value: 10, spendUsd: 10, runs: 1 })
  })

  it('zero successes is unavailable, never 0 or a division by zero; cost per run still has a value', () => {
    const rows = [fixRow('A', { outcome: 'refailed' }), fixRecord('run-a', 4)]
    expect(run('cost.per-success:fixdirect', rows)).toMatchObject({ state: 'unavailable', reason: 'NO_COVERED_SUCCESS', value: null, spendUsd: 4, successes: 0 })
    expect(run('cost.per-run:fixdirect', rows)).toMatchObject({ state: 'ok', value: 4 })
  })

  it('no records at all: unavailable', () => {
    expect(run('cost.per-run:fixdirect', [fixRow('A')])).toMatchObject({ state: 'unavailable', reason: 'NO_TASK_METRICS', value: null })
  })

  it('a pending unit is no success', () => {
    const rows = [fixRow('P', { outcome: 'pending-window' }), fixRow('A'), fixRecord('run-a', 1)]
    expect(run('cost.per-success:fixdirect', rows)).toMatchObject({ state: 'ok', value: 1, successes: 1, coverage: 1, settled: 1 })
  })
})

describe('spend belongs to the skill that wrote the record (§4.3)', () => {
  it('another skill\'s record (e.g. automation-review triage on the same rows) is never this skill\'s spend', () => {
    const rows = [fixRow('A'), fixRow('B'), fixRecord('run-a', 3), tm('triage-B', { costUsd: 50 })]
    expect(run('cost.per-success:fixdirect', rows)).toMatchObject({ spendUsd: 3, runs: 1 })
  })
  it('a ratio from records carries no session count (records have none)', () => {
    expect(run('cost.per-success:fixdirect', [fixRow('A'), fixRecord('run-a', 3)])).not.toHaveProperty('sessions')
  })
})

describe('tokens.per-success', () => {
  it('a record with no step tokens → TOKENS_NOT_REPORTED, never a number; the USD is unaffected', () => {
    const rows = [fixRow('A'), fixRow('B'), fixRecord('run-a', 2)]
    expect(run('tokens.per-success:fixdirect', rows)).toMatchObject({ state: 'unavailable', reason: 'TOKENS_NOT_REPORTED', value: null })
    expect(run('cost.per-success:fixdirect', rows)).toMatchObject({ value: 1, spendUsd: 2 })
  })
})

describe('success comes from the success metric itself', () => {
  const plan = (id, facts) => ({ ...fixRow(id), id: `plan-scenario:BCIN-2:${id}`, lane: 'plan-scenario', facts })
  const record = (skill, type, runId, costUsd) => tm(`${type}:${runId}`, { skill, type, runId, view: null, job: null, pipeline: null, agentVerdict: null, date: '2026-11-16', costUsd })

  it('plan.approved: scenario rows under the same run are not runs; only the plan row counts', () => {
    const p = plan('plan', { kind: 'plan', status: 'approved' })
    const sc = plan('sc1', { kind: 'scenario', inDraft: true })
    expect(run('cost.per-success:plan', [p, sc, record('qa-test-plan', 'plan_round', 'BCIN-2', 6)])).toMatchObject({ state: 'ok', value: 6, successes: 1, runs: 1 })
  })

  it('run.detection: a confirmed finding (real or duplicate) is the success', () => {
    const f = (id, verdict) => ({ ...fixRow(id), id: `run-finding:BCIN-3:${id}`, lane: 'run-finding', facts: { kind: 'finding', verdict } })
    const rows = [f('1', 'real'), f('2', 'duplicate'), f('3', 'false-alarm'), record('qa-test-run', 'test_run', '20261116-0900', 9)]
    expect(run('cost.per-success:run', rows)).toMatchObject({ value: 4.5, successes: 2, runs: 1, unitCount: 1 })
  })
})

describe('trace: every cost number drills down to its records', () => {
  it('lists the records behind the number: hits have a known cost, misses do not', () => {
    const known = fixRecord('run-a', 7)
    const unknown = fixRecord('run-b', null, { attempts: [attempt(1, 'session', null)] })
    const trace = traceOf(run('cost.per-run:fixdirect', [fixRow('A'), known, unknown], { includeUnits: true }))
    expect(trace.hits.map((t) => t.rowId)).toEqual([known.id])
    expect(trace.misses.map((t) => t.rowId)).toEqual([unknown.id])
    expect(trace.sessions).toBeUndefined()
  })

  it('without includeUnits there are no units on the result', () => {
    const result = run('cost.per-success:fixdirect', [fixRow('A'), fixRecord('run-a', 1)])
    expect(result.units).toBeUndefined()
    expect(result.sessionUnits).toBeUndefined()
  })
})

// automation-review (SPEC-scorecard-areview §4 cost, T21): rows shaped as settle leaves them.
// SPEC D6: automation-review is an adopted skill, so its cost is the sum of its task-metric records (never a session).
describe('automation-review cost per success: computed values (task-metric records)', () => {
  const arCtx = { sources: new Map([...COST_SOURCES, ...['areview-summary', 'areview-hand', 'areview-outcomes'].map((id) => [id, { status: 'ok' }])]) }
  const arRow = (tc, facts = {}) => ({
    ...pipelineRow(tc), id: `pipeline-tc:areview:afternoon:2026-11-17:JOB_A:${tc}`,
    source: { kind: 'areview-case', ref: `output/automation-review/afternoon/2026-11-17/cases/${tc}.json#c1`, hash: null, readAt: '2026-11-17T00:00:00Z' },
    facts: { tc, origin: 'areview', runId: 'afternoon:2026-11-17', triage: 'script', hand: null, inSummary: true, ...facts },
  })
  const record = (key, attempts) => tm(key, { date: '2026-11-17', view: 'LibraryHome', attempts })

  it('areview: records of 3.00 USD over 3 summary calls, 2 assessed → 1.50 per success, 3.00 per run, full coverage', () => {
    const calls = [arRow('TC1_01'), arRow('TC2_01'), arRow('TC3_01', { triage: 'not-assessed' })]
    const rows = [...calls, record('a', [attempt(1, 'judge', 1)]), record('b', [attempt(1, 'judge', 1)]), record('c', [attempt(1, 'rule', 1)])]
    expect(run('cost.per-success:areview', rows, arCtx)).toMatchObject({ state: 'ok', value: 1.5, spendUsd: 3, successes: 2, runs: 1, coverage: 1 })
    expect(run('cost.per-run:areview', rows, arCtx)).toMatchObject({ value: 3, runs: 1 })
    expect(run('cost.coverage:areview', rows, arCtx)).toMatchObject({ k: 3, n: 3 })
  })

  it('areviewhand: the hand attempts of the records (4.00 USD) over 2 executor verdicts, 1 conclusive → 4.00; a person-only verdict is no unit', () => {
    const checked = [arRow('TC1_01', { hand: 'hand-pass', handBy: 'hand-check' }), arRow('TC2_01', { hand: 'fallback', handBy: 'hand-check' })]
    const personOnly = arRow('TC3_01', { hand: 'product', handBy: 'person', executorHand: null })
    const rows = [...checked, personOnly, record('a', [attempt(1, 'judge', 9), attempt(2, 'hand', 3)]), record('b', [attempt(1, 'rule', 0), attempt(2, 'hand-retry', 1)])]
    expect(run('cost.per-success:areviewhand', rows, arCtx)).toMatchObject({ state: 'ok', value: 4, successes: 1, runs: 1 })
  })

  it('without the taskmetrics receipt every adopted cost id is SOURCE_NOT_COLLECTED, never a number', () => {
    const noTm = { sources: new Map([...arCtx.sources].filter(([id]) => id !== 'taskmetrics')) }
    expect(run('cost.per-success:areview', [arRow('TC1_01')], noTm)).toMatchObject({ state: 'error', reason: 'SOURCE_NOT_COLLECTED:taskmetrics', value: null })
  })

  it('catalog: the adopted cost ids need the success metric\'s sources plus taskmetrics, not usage', () => {
    expect(catalogEntry('cost.coverage:areview')).toMatchObject({ kind: 'rate', stage: 2, requiredSources: ['areview-summary', 'taskmetrics'] })
    expect(catalogEntry('cost.per-success:areviewhand')).toMatchObject({ kind: 'ratio', requiredSources: ['areview-hand', 'taskmetrics'] })
  })
})
