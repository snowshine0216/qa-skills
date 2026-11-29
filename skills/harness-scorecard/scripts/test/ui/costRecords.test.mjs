// The records behind a function's Spend (SPEC-unit-details §2.4, SPEC-records-only T39): the same task-metric
// records as cost.total:<function>, each with its path, attempts, model, cost and its source, or why it has none.
import { describe, expect, it } from 'vitest'
import { rowPredicate } from '../../lib/metrics/filters.mjs'
import { functionById } from '../../lib/metrics/functions.mjs'
import { totalMetricFor } from '../../lib/metrics/totals.mjs'
import { costRecords } from '../../lib/ui/costRecords.mjs'
import { attempt, tm } from '../metrics/taskMetricFixtures.mjs'

const REF = 'defect-verify/BCED-8036/20261118T0604Z-claude/metrics/BCED-8036.json'
const verify = (id, { date = '2026-11-18', ref = REF, attempts = [attempt(1, 'verify', 14.47, 3580)], ...facts } = {}) => {
  const row = tm(id, { skill: 'defect-verify', type: 'defect_verification', date, view: null, job: null, attempts, jiraKey: 'BCED-8036', runId: '20261118T0604Z-claude', ...facts })
  return { ...row, model: 'claude-opus-5-5', source: { ...row.source, kind: 'taskmetrics', ref } }
}
const rtt = functionById('defect-verify')

describe('costRecords', () => {
  it('lists the function\'s records with their path, key, model, cost, its source, time and attempts', () => {
    const records = costRecords(rtt, [verify('BCED-8036', { costSource: 'backfill', context: { backfill_from: 'session-usage:claude:df5ecbea' } })], { filter: {} })
    expect(records).toEqual([{
      rowId: 'task-metric:defect-verify:BCED-8036', path: REF, date: '2026-11-18', skill: 'defect-verify', taskType: 'defect_verification',
      runId: '20261118T0604Z-claude', rerunOf: null, job: null, key: 'BCED-8036', pipeline: 'grid', tcId: null, model: 'claude-opus-5-5', costUsd: 14.47, costSource: 'backfill', elapsedSeconds: 3580,
      backfillFrom: 'session-usage:claude:df5ecbea', costNote: null,
      attempts: [{ n: 1, kind: 'verify', outcome: 'ok', model: 'm', elapsedSeconds: 3580, costUsd: 14.47, thinkingEffort: null }],
    }])
  })
  it('each attempt carries its thinking effort when the record has one (SPEC-nft-tab-layout L5)', () => {
    const [r] = costRecords(rtt, [verify('BCED-1', { attempts: [{ ...attempt(1, 'verify', 1), thinking_effort: 'high' }, attempt(2, 'verify', 1)] })], { filter: {} })
    expect(r.attempts.map((a) => a.thinkingEffort)).toEqual(['high', null])
  })
  it('a record with an attempt of unknown cost says why in words, never 0', () => {
    const [r] = costRecords(rtt, [verify('BCFR-6572', { attempts: [attempt(1, 'verify', null)] })], { filter: {} })
    expect([r.costUsd, r.costSource, r.costNote]).toEqual([null, 'unavailable', 'no cost in the record: an attempt has no llm_cost_usd'])
  })
  it('the same records as the Spend: another function\'s records and records outside the filter are out', () => {
    const other = tm('plan', { skill: 'qa-test-plan', type: 'plan_round', date: '2026-11-18' })
    const old = verify('old', { date: '2026-11-10', ref: 'defect-verify/BCED-1/r/metrics/BCED-1.json' })
    const rows = [verify('BCED-8036'), other, old]
    const filter = { from: '2026-11-16' }
    const spend = totalMetricFor('cost.total', rtt)(rows, { sources: new Map([['taskmetrics', { status: 'ok' }]]), unitFilter: rowPredicate(filter) })
    const records = costRecords(rtt, rows, { filter })
    expect(records.map((r) => r.rowId)).toEqual(['task-metric:defect-verify:BCED-8036'])
    expect(records.length).toBe(spend.n)
  })
  it('newest first, then by path', () => {
    const a = verify('a', { date: '2026-11-17', ref: 'defect-verify/A-1/r/metrics/a.json' })
    const b = verify('b', { ref: 'defect-verify/B-1/r/metrics/b.json' })
    const c = verify('c', { ref: 'defect-verify/A-2/r/metrics/c.json' })
    expect(costRecords(rtt, [a, b, c], { filter: {} }).map((r) => r.rowId)).toEqual(['c', 'b', 'a'].map((id) => `task-metric:defect-verify:${id}`))
  })
  it('a function with no task source (Formal verification) has no records', () => {
    expect(costRecords(functionById('formal-verification'), [verify('BCED-8036')], { filter: {} })).toEqual([])
  })
})
