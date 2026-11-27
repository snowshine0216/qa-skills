// New feature test → by feature: cost per skill per feature (SPEC-unit-details §2.8), from task-metric records
// (SPEC-records-only, T39). Pure. A record on two features (a shared_session over runs of both) shows its full
// cost in both, marked shared; the All features row counts each record once and equals the function's Spend.
import { describe, expect, it } from 'vitest'
import { rowPredicate } from '../../lib/metrics/filters.mjs'
import { functionById } from '../../lib/metrics/functions.mjs'
import { totalMetricFor } from '../../lib/metrics/totals.mjs'
import { featureCost } from '../../lib/ui/featureCost.mjs'
import { attempt, tm } from '../metrics/taskMetricFixtures.mjs'

const NFT = functionById('new-feature-test')
const spendOf = (rows, filter = {}) => totalMetricFor('cost.total', NFT)(rows, { sources: new Map([['taskmetrics', { status: 'ok' }]]), unitFilter: rowPredicate(filter) })

const TYPES = Object.freeze({ 'qa-test-plan': 'plan_round', 'qa-test-run': 'test_run', 'qa-wdio-author': 'wdio_author_run', 'qa-wdio-fix-jobs': 'wdio_fix_run' })
// One record of `skill` on `features`: one feature is its jira_key; several make it a shared_session over their runs.
const record = (id, skill, features, costUsd, date = '2026-11-17') => tm(id, {
  skill, type: features.length > 1 ? 'shared_session' : TYPES[skill], date, view: null, job: null, attempts: [attempt(1, 'session', costUsd)],
  runId: id, roundId: id, jiraKey: features.length === 1 ? features[0] : null,
  context: features.length > 1 ? { shared_runs: features.map((key) => `${skill}/${key}/runs/${id}`).join(';') } : {},
})
const ROWS = [
  record('p1', 'qa-test-plan', ['BCIN-1'], 8.45),
  record('r1', 'qa-test-run', ['BCIN-1'], 99.13),
  record('r2', 'qa-test-run', ['BCIN-1', 'BCIN-2'], 10),
  record('a1', 'qa-wdio-author', ['BCIN-2'], null),
  record('pr', 'qa-test-plan', ['BCIN-2'], 4),
  record('nf', 'qa-test-run', [], 1.5),
  record('fx', 'qa-wdio-fix-jobs', ['BCIN-1'], 38),
  record('old', 'qa-test-plan', ['BCIN-1'], 50, '2026-11-10'),
]
// Records have no receipts-began cut-off: a date filter is what leaves the old record out.
const options = { filter: { from: '2026-11-16' }, asOf: '2026-11-18', receipts: [] }

describe('featureCost for one feature', () => {
  it('per skill: reported USD, k / n records, and how many were shared with another feature', () => {
    expect(featureCost(ROWS, 'BCIN-1', options)).toEqual({
      skills: {
        'qa-test-plan': { usd: 8.45, k: 1, n: 1, shared: 0 },
        'qa-test-run': { usd: 109.13, k: 2, n: 2, shared: 1 },
        'qa-wdio-author': { usd: null, k: 0, n: 0, shared: 0 },
      },
      total: { usd: 117.58, k: 3, n: 3, shared: 1 },
    })
  })
  it('a record with no cost lowers coverage, never adds 0; each record is in its own skill column and once in the total', () => {
    const cost = featureCost(ROWS, 'BCIN-2', options)
    expect(cost.skills['qa-wdio-author']).toEqual({ usd: null, k: 0, n: 1, shared: 0 })
    expect(cost.skills['qa-test-plan']).toEqual({ usd: 4, k: 1, n: 1, shared: 0 })
    expect(cost.skills['qa-test-run']).toEqual({ usd: 10, k: 1, n: 1, shared: 1 })
    expect(cost.total).toEqual({ usd: 14, k: 2, n: 3, shared: 1 })
  })
  it('another function\'s record on the feature (qa-wdio-fix-jobs) is not New feature test cost', () => {
    expect(featureCost(ROWS, 'BCIN-1', options).total.usd).toBe(117.58)
  })
})

describe('featureCost for all features', () => {
  it('counts each record once, so the total equals the New feature test Spend', () => {
    const all = featureCost(ROWS, null, options)
    const spend = spendOf(ROWS, options.filter)
    expect(all.total.usd).toBeCloseTo(spend.value, 6)
    expect([all.total.k, all.total.n]).toEqual([spend.k, spend.n])
    expect(all.total.shared).toBe(0)
  })
  it.each([[{}], [{ from: '2026-11-17' }], [{ feature: 'BCIN-1' }], [{ to: '2026-11-16' }], [{ to: '2026-11-09' }]])('under the filter %j it still equals the Spend', (filter) => {
    const all = featureCost(ROWS, null, { ...options, filter })
    const spend = spendOf(ROWS, filter)
    expect([all.total.usd ?? null, all.total.k, all.total.n]).toEqual([spend.value === null ? null : expect.closeTo(spend.value, 6), spend.k ?? 0, spend.n ?? 0])
  })
})
