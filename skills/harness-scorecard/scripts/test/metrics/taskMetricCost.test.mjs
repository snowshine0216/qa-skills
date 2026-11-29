// Cost, time and the new areview metrics of adopted skills read task-metric rows only (SPEC D6, criterion 5).
import { describe, expect, it } from 'vitest'
import { METRIC_FUNCTIONS } from '../../lib/metrics/index.mjs'
import { breakdown, computeOne } from '../../lib/metrics/compute.mjs'
import { catalogEntry } from '../../lib/metrics/catalog.mjs'
import { attempt, legacyTc, receipt, tm } from './taskMetricFixtures.mjs'
import { sessionRow, run1 } from './costFixtures.mjs'

const base = ['areview-summary', 'areview-hand', 'areview-outcomes', 'areview-fix', 'github', 'usage', 'qa-wdio-fix-jobs', 'jira']
const withTm = [...base, 'taskmetrics'].map((id) => receipt(id))
const opts = { receipts: withTm, asOf: '2026-11-30' }
const run = (id, rows, extra = {}) => computeOne(id, rows, { ...opts, ...extra })

const rows = [
  tm('t1', { costUsd: 2, tcId: 'TC1_01' }),
  tm('t2', { attempts: [attempt(1, 'judge', 1, 10), attempt(2, 'judge-repair', 3, 20), attempt(3, 'hand', 4, 30), attempt(4, 'hand-retry', 1, 5)], tcId: 'TC2_01' }),
  tm('t3', { pipeline: 'customapp', view: 'CustomAppWebTest', costUsd: 5, humanMinutes: 7 }),
  tm('run1', { type: 'review_run', agentVerdict: null, costUsd: 1, attempts: [attempt(1, 'orchestrate', 1, 100)], elapsedSeconds: 600 }),
  tm('fix1', { type: 'script_fix', agentVerdict: 'draft-pr', costUsd: 6 }),
  legacyTc('TC1_01', { view: 'Grid', build: 1 }),
]

describe('cost of adopted skills is the sum of task-metric rows', () => {
  it('cost.total:automation-review sums every non-fix record, and reads the taskmetrics receipt, not usage', () => {
    expect(run('cost.total:automation-review', rows).value).toBeCloseTo(2 + 9 + 5 + 1)
    expect(catalogEntry('cost.total:automation-review').requiredSources).toEqual(['taskmetrics'])
  })

  it('the hand cost is the sum of attempts whose kind starts with hand; the rest of the records is the review', () => {
    expect(run('cost.per-run:areviewhand', rows).value).toBeCloseTo(5) // one run, hand attempts 4 + 1
    expect(run('cost.per-run:areview', rows).value).toBeCloseTo(2 + 4 + 5 + 1) // t1 2, t2 judge 1+3, t3 5, run 1
    expect(run('cost.per-run:fixareview', rows).value).toBeCloseTo(6)
  })

  it('cost per success divides by the success metric hits; success units follow the filter', () => {
    const r = run('cost.per-success:areview', rows)
    expect(r.state).toBe('ok')
    expect(r.value).toBeCloseTo(12 / 1)
    expect(r.successes).toBe(1)
  })

  // T43B: the elapsed figure is the wall time (wallMs); AI time comes from record steps (taskCostMetrics.test.mjs).
  it('wall time of areview is the review_run record; a hand record counts its hand attempts', () => {
    expect(run('time.active-per-run:areview', rows).wallMs).toBe(600 * 1000)
    expect(run('time.active-per-run:areviewhand', rows).wallMs).toBe(35 * 1000)
  })

  it('an unavailable cost never counts as 0: coverage drops and the value excludes it', () => {
    const unknown = tm('u', { attempts: [attempt(1, 'judge', null)] })
    const r = run('cost.total:automation-review', [rows[0], unknown])
    expect(r.value).toBe(2)
    expect(r.reasons).toContain('COST_COVERAGE:1/2')
  })

  it('without task-metric rows the metric is unavailable; without the receipt it is SOURCE_NOT_COLLECTED; sessions are never read', () => {
    const session = sessionRow('s1', [], { runs: run1('automation-review', 'automation-review/afternoon/2026-11-20'), costUsd: 9 })
    expect(run('cost.total:automation-review', [session])).toMatchObject({ state: 'unavailable', reason: 'NO_TASK_METRICS', value: null })
    expect(run('cost.per-run:areview', [session], { receipts: base.map((id) => receipt(id)) })).toMatchObject({ state: 'error', reason: 'SOURCE_NOT_COLLECTED:taskmetrics' })
    expect(run('cost.total:defect-verify', [session])).toMatchObject({ state: 'unavailable', reason: 'NO_TASK_METRICS' })
  })

  it('the skills adopted in T37 never read sessions either', () => {
    const session = sessionRow('s2', [], { runs: run1('qa-test-plan', 'qa-test-plan/X'), costUsd: 3 })
    expect(run('cost.total:new-feature-test', [session])).toMatchObject({ state: 'unavailable', reason: 'NO_TASK_METRICS', value: null })
  })

  it('defect-verify records pay the verify cost', () => {
    const v = tm('v1', { skill: 'defect-verify', type: 'defect_verification', costUsd: 4, view: null, job: null, pipeline: 'bcin' })
    expect(run('cost.total:defect-verify', [v]).value).toBe(4)
  })

  // T24: the old function id is an alias, so a metric id built from it resolves to Defect verify's.
  it('cost.total:rtt-verify and time.active-total:rtt-verify resolve like the defect-verify ids', () => {
    const v = tm('v1', { skill: 'defect-verify', type: 'defect_verification', costUsd: 4, view: null, job: null, pipeline: 'bcin' })
    expect(run('cost.total:rtt-verify', [v])).toEqual(run('cost.total:defect-verify', [v]))
    expect(run('time.active-total:rtt-verify', [v])).toEqual(run('time.active-total:defect-verify', [v]))
    expect(run('cost.total:rtt-verify', [v]).metricId).toBe('cost.total:defect-verify')
    expect(catalogEntry('cost.total:rtt-verify')).toBe(catalogEntry('cost.total:defect-verify'))
    expect(breakdown('cost.total:rtt-verify', [v], { ...opts, dim: 'pipeline' })).toEqual(breakdown('cost.total:defect-verify', [v], { ...opts, dim: 'pipeline' }))
  })
})

describe('breakdowns of cost metrics', () => {
  it('cost.total by pipeline sums per pipeline; by platform version too; attempt splits first and retry', () => {
    const byPipeline = breakdown('cost.total:automation-review', rows, { ...opts, dim: 'pipeline' })
    expect(Object.fromEntries(byPipeline.filter((g) => g.result.value !== null).map((g) => [g.key, g.result.value]))).toEqual({ grid: 12, customapp: 5 })
    expect(byPipeline.map((g) => g.key)).toEqual(expect.arrayContaining(['grid', 'customapp', 'libraryhome', 'reporteditor', 'subscription']))
    const byAttempt = breakdown('cost.total:automation-review', rows, { ...opts, dim: 'attempt' })
    expect(byAttempt.map((g) => g.key).sort()).toEqual(['first', 'retry'])
  })
})

describe('new areview metrics', () => {
  it('areview.attempts-mean: mean attempts per task over triage records', () => {
    const r = run('areview.attempts-mean', rows)
    expect(r.value).toBeCloseTo((1 + 4 + 1) / 3)
    expect(r.runs).toBe(3)
  })
  it('areview.retry-cost-share: cost of attempts with n>1 over the total', () => {
    const r = run('areview.retry-cost-share', rows)
    expect(r.value).toBeCloseTo((3 + 4 + 1) / (2 + 9 + 5))
  })
  it('areview.human-minutes sums the minutes people reported, and is unavailable without records', () => {
    expect(run('areview.human-minutes', rows).value).toBe(7)
    expect(run('areview.human-minutes', []).state).toBe('unavailable')
  })
  // Issue #1307: grid:2026-11-26-2 re-ran TC9_01 of grid:2026-11-26 the same day.
  it('a same-day re-run is a retry of its base run: one case, its attempts are retries, Spend keeps both', () => {
    const rerunRows = [
      tm('a', { tcId: 'TC9_01', runId: 'grid:2026-11-26', attempts: [attempt(1, 'judge', 1), attempt(2, 'judge-repair', 2)] }),
      tm('b', { tcId: 'TC9_01', runId: 'grid:2026-11-26-2', attempts: [attempt(1, 'judge', 4)] }),
    ]
    expect(run('areview.attempts-mean', rerunRows)).toMatchObject({ value: 3, runs: 1 })
    expect(run('areview.retry-cost-share', rerunRows)).toMatchObject({ retryUsd: 6, totalUsd: 7 })
    expect(run('areview.retry-cost-share', rerunRows).value).toBeCloseTo(6 / 7)
    expect(run('cost.total:automation-review', rerunRows).value).toBe(7)
  })
  it('all three are catalogued and break down by pipeline and platform version', () => {
    ;['areview.attempts-mean', 'areview.retry-cost-share', 'areview.human-minutes'].forEach((id) => {
      expect(catalogEntry(id).dims).toEqual(expect.arrayContaining(['pipeline', 'platform-version', 'attempt']))
      expect(METRIC_FUNCTIONS[id]).toBeTypeOf('function')
    })
  })
})
