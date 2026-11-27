// T37 (Phase 9): qa-test-plan, qa-test-run, qa-wdio-author and qa-wdio-fix-jobs are adopted. Their cost keys
// (plan, run, author, fixdirect) and the New feature test / Automation fix Spend read task-metric rows only:
// every task type of the skill (its own run type plus a backfilled shared_session), each record once.
import { describe, expect, it } from 'vitest'
import { computeOne } from '../../lib/metrics/compute.mjs'
import { catalogEntry } from '../../lib/metrics/catalog.mjs'
import { FUNCTION_TASK_SOURCES, TASK_SOURCES } from '../../lib/metrics/taskCost.mjs'
import { attempt, receipt, step, tm } from './taskMetricFixtures.mjs'
import { fixRow, run1, sessionRow } from './costFixtures.mjs'

const ids = ['github', 'qa-test-plan', 'qa-test-run', 'qa-wdio-fix-jobs', 'qa-wdio-author', 'areview-fix', 'jira', 'usage', 'taskmetrics']
const opts = { receipts: ids.map((id) => receipt(id)), asOf: '2026-11-30' }
const run = (id, rows) => computeOne(id, rows, opts)

// A record of one of the four skills: run_id is its run folder (fix-jobs, plan) or run name (run, author).
// T43B: its one step's ai_seconds equals the elapsed seconds, so AI time and wall time agree here.
const rec = (skill, type, key, { runId = key, costUsd = 1, elapsed = 10, attempts } = {}) =>
  tm(key, { skill, type, runId, view: null, job: null, pipeline: null, agentVerdict: null, attempts: attempts ?? [attempt(1, 'session', costUsd, elapsed)], steps: [step('session', { ai: elapsed })] })

describe('the four skills\' descriptors', () => {
  it('each reads every task type of its skill, all attempts, time from the attempts', () => {
    expect(TASK_SOURCES.plan).toEqual({ skill: 'qa-test-plan', types: null, attempts: 'all', elapsed: 'attempts' })
    expect(TASK_SOURCES.run).toEqual({ skill: 'qa-test-run', types: null, attempts: 'all', elapsed: 'attempts' })
    expect(TASK_SOURCES.author).toEqual({ skill: 'qa-wdio-author', types: null, attempts: 'all', elapsed: 'attempts' })
    expect(TASK_SOURCES.fixdirect).toEqual({ skill: 'qa-wdio-fix-jobs', types: null, attempts: 'all', elapsed: 'attempts' })
  })

  it('a function lists its descriptors: New feature test = plan + run + author, Automation fix = fixareview + fixdirect', () => {
    expect(FUNCTION_TASK_SOURCES['new-feature-test']).toEqual([TASK_SOURCES.plan, TASK_SOURCES.run, TASK_SOURCES.author])
    expect(FUNCTION_TASK_SOURCES['automation-fix']).toEqual([TASK_SOURCES.fixareview, TASK_SOURCES.fixdirect])
    expect(FUNCTION_TASK_SOURCES['defect-verify']).toEqual([TASK_SOURCES.verify])
    expect(FUNCTION_TASK_SOURCES['formal-verification']).toBeUndefined()
  })
})

describe('cost keys of the four skills read records', () => {
  it('cost.per-run:<key> is the sum of its records over its distinct run ids', () => {
    const rows = [rec('qa-test-plan', 'plan_round', 'BCIN-1', { costUsd: 3 }), rec('qa-test-plan', 'plan_round', 'BCIN-2', { costUsd: 5 })]
    expect(run('cost.per-run:plan', rows)).toMatchObject({ state: 'ok', value: 4, spendUsd: 8, runs: 2, coverage: 1 })
    expect(run('cost.per-run:run', [rec('qa-test-run', 'test_run', '20261118-0952', { costUsd: 7 })])).toMatchObject({ value: 7, runs: 1 })
    expect(run('cost.per-run:author', [rec('qa-wdio-author', 'wdio_author_run', '20261119T0149Z', { costUsd: 2 })])).toMatchObject({ value: 2, runs: 1 })
  })

  it('a shared_session record counts once and adds no run: its usd-0 link record and the host run share one run id', () => {
    const link = rec('qa-wdio-fix-jobs', 'wdio_fix_run', 'wdio_fix:F1', { runId: 'F1', costUsd: 0, elapsed: 600 })
    const shared = rec('qa-wdio-fix-jobs', 'shared_session', 'shared_session:claude:s1', { runId: 'F1', elapsed: 0, attempts: [attempt(1, 'shared', 40, 0)] })
    const other = rec('qa-wdio-fix-jobs', 'wdio_fix_run', 'wdio_fix:F2', { runId: 'F2', costUsd: 0 })
    expect(run('cost.per-run:fixdirect', [link, shared, other])).toMatchObject({ state: 'ok', value: 20, spendUsd: 40, runs: 2, coverage: 1 })
    expect(run('time.active-per-run:fixdirect', [link, shared, other])).toMatchObject({ activeMs: 610_000, wallMs: 610_000, runs: 2 })
  })

  it('a record with no known cost lowers coverage, never adds 0', () => {
    const known = rec('qa-wdio-fix-jobs', 'wdio_fix_run', 'wdio_fix:F1', { runId: 'F1', costUsd: 4 })
    const unknown = rec('qa-wdio-fix-jobs', 'wdio_fix_run', 'wdio_fix:F2', { runId: 'F2', costUsd: null })
    const result = run('cost.per-run:fixdirect', [known, unknown])
    expect(result).toMatchObject({ state: 'partial', spendUsd: 4, runs: 2, coverage: 0.5 })
    expect(result.reasons).toContain('COST_COVERAGE:1/2')
  })

  it('sessions of the four skills are never read', () => {
    const session = sessionRow('s1', [], { costUsd: 9, runs: run1('qa-test-plan', 'qa-test-plan/BCIN-1') })
    expect(run('cost.per-run:plan', [session])).toMatchObject({ state: 'unavailable', reason: 'NO_TASK_METRICS', value: null })
  })

  it('the cost ids need the success metric\'s sources plus taskmetrics, not usage', () => {
    expect(catalogEntry('cost.coverage:plan')).toMatchObject({ requiredSources: ['qa-test-plan', 'taskmetrics'] })
    expect(catalogEntry('cost.per-run:run').requiredSources).toEqual(['qa-test-run', 'taskmetrics'])
    expect(catalogEntry('cost.per-run:author').requiredSources).toEqual(['github', 'taskmetrics'])
    expect(catalogEntry('cost.per-success:fixdirect')).toMatchObject({ requiredSources: ['github', 'taskmetrics'], optionalSources: ['qa-wdio-fix-jobs', 'areview-fix'] })
    expect(catalogEntry('cost.per-run:fixdirect').dims).toEqual(expect.arrayContaining(['model', 'pipeline', 'attempt']))
  })
})

describe('function totals read records only', () => {
  const plan = rec('qa-test-plan', 'plan_round', 'BCIN-1', { costUsd: 3, elapsed: 100 })
  const testRun = rec('qa-test-run', 'test_run', 'R1', { costUsd: 5, elapsed: 200 })
  const author = rec('qa-wdio-author', 'wdio_author_run', 'A1', { costUsd: 0, elapsed: 300 })
  const authorShared = rec('qa-wdio-author', 'shared_session', 'shared_session:claude:a', { runId: 'A1', elapsed: 0, attempts: [attempt(1, 'shared', 2, 0)] })

  it('cost.total:new-feature-test = plan + run + author records, each record once', () => {
    expect(run('cost.total:new-feature-test', [plan, testRun, author, authorShared])).toMatchObject({ state: 'ok', value: 10, k: 4, n: 4 })
    expect(run('time.active-total:new-feature-test', [plan, testRun, author, authorShared])).toMatchObject({ state: 'ok', value: 600_000, wallMs: 600_000, n: 4 })
  })

  it('cost.total:automation-fix = script_fix records of automation-review + qa-wdio-fix-jobs records, no session part', () => {
    const fixareview = tm('fix-A', { type: 'script_fix', agentVerdict: 'draft-pr', costUsd: 6 })
    const fixdirect = rec('qa-wdio-fix-jobs', 'wdio_fix_run', 'wdio_fix:F1', { runId: 'F1', costUsd: 2.5 })
    const session = sessionRow('s1', [], { costUsd: 9, runs: run1('qa-wdio-fix-jobs', 'qa-wdio-fix-jobs/F9') })
    expect(run('cost.total:automation-fix', [fixareview, fixdirect, session])).toMatchObject({ state: 'ok', value: 8.5, k: 2, n: 2, notes: { source: 'taskmetrics', records: 2 } })
    expect(run('cost.total:automation-fix', [session])).toMatchObject({ state: 'unavailable', reason: 'NO_TASK_METRICS' })
  })

  it('a review record is not an Automation fix record, and a fix record is no New feature test record', () => {
    const review = tm('t1', { costUsd: 4 })
    const fixdirect = rec('qa-wdio-fix-jobs', 'wdio_fix_run', 'wdio_fix:F1', { runId: 'F1', costUsd: 1 })
    expect(run('cost.total:automation-fix', [review, fixdirect, plan]).value).toBe(1)
    expect(run('cost.total:new-feature-test', [review, fixdirect, plan]).value).toBe(3)
  })

  it('automation-fix and new-feature-test need only taskmetrics; formal-verification too (T41: it read usage before)', () => {
    ;['automation-fix', 'new-feature-test'].forEach((fn) => {
      expect(catalogEntry(`cost.total:${fn}`)).toMatchObject({ requiredSources: ['taskmetrics'], optionalSources: [] })
      expect(catalogEntry(`time.active-total:${fn}`).dims).toEqual(expect.arrayContaining(['pipeline', 'platform-version', 'attempt']))
    })
    expect(catalogEntry('cost.total:formal-verification').requiredSources).toEqual(['taskmetrics'])
  })

  it('a fix row of either origin is no record: only records pay', () => {
    expect(run('cost.total:automation-fix', [fixRow('A', { origin: 'direct' })])).toMatchObject({ state: 'unavailable', reason: 'NO_TASK_METRICS' })
  })
})
