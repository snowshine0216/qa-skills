// New feature test → by feature: cost per skill per feature (SPEC-unit-details §2.8). Pure. A session
// that paid for two features shows its full cost in both, marked shared (owner 2026-11-18); the All
// features row counts each session once and equals the function's Spend.
import { describe, expect, it } from 'vitest'
import { rowPredicate } from '../../lib/metrics/filters.mjs'
import { totalMetricFor } from '../../lib/metrics/totals.mjs'
import { featureCost } from '../../lib/ui/featureCost.mjs'

// T37: the New feature test Spend reads task-metric records; this table still reads sessions until T39 moves it.
// Until then its All features row is checked against the session rule it was built on: the session total of the
// New feature test skills (a fake function with formal-verification's id, the only total with no task source).
const SESSION_NFT = Object.freeze({ id: 'formal-verification', skills: ['plan', 'run', 'author'] })
const sessionSpend = (rows, filter = {}) => totalMetricFor('cost.total', SESSION_NFT)(rows, { sources: new Map([['usage', { status: 'ok' }]]), unitFilter: rowPredicate(filter) })

const source = { kind: 'claude-transcript', ref: 't', hash: null, readAt: '2026-11-18T00:00:00Z' }
const session = (id, skills, features, costUsd, extra = {}) => ({
  id: `session-usage:claude:${id}`, lane: 'session-usage', date: '2026-11-17', project: null, view: null, job: null, model: null, source,
  facts: {
    runtime: 'claude', sessionId: id, status: costUsd === null ? 'not-reported' : 'reported', costUsd, activeMs: 60000,
    runs: skills.map((skill) => ({ skill, runDir: `${skill}/x` })), attribution: { class: 'single', rowIds: [], features }, ...extra,
  },
})
const ROWS = [
  session('p1', ['qa-test-plan'], ['BCIN-1'], 8.45),
  session('r1', ['qa-test-run'], ['BCIN-1'], 99.13),
  session('r2', ['qa-test-run'], ['BCIN-1', 'BCIN-2'], 10),
  session('a1', ['qa-wdio-author'], ['BCIN-2'], null),
  session('pr', ['qa-test-plan', 'qa-test-run'], ['BCIN-2'], 4),
  session('nf', ['qa-test-run'], [], 1.5),
  session('fx', ['qa-wdio-fix-jobs'], ['BCIN-1'], 38),
  session('mix', ['qa-test-run', 'qa-wdio-fix-jobs'], ['BCIN-1'], 7),
  { ...session('old', ['qa-test-plan'], ['BCIN-1'], 50), date: '2026-11-10' },
]
const options = { filter: {}, asOf: '2026-11-18', receipts: [] }

describe('featureCost for one feature', () => {
  it('per skill: reported USD, k / n sessions, and how many were shared with another feature', () => {
    expect(featureCost(ROWS, 'BCIN-1', options)).toEqual({
      skills: {
        'qa-test-plan': { usd: 8.45, k: 1, n: 1, shared: 0 },
        'qa-test-run': { usd: 109.13, k: 2, n: 2, shared: 1 },
        'qa-wdio-author': { usd: null, k: 0, n: 0, shared: 0 },
      },
      total: { usd: 117.58, k: 3, n: 3, shared: 1 },
    })
  })
  it('an unreported session lowers coverage, never adds 0; a session that ran two skills counts in both columns once in the total', () => {
    const cost = featureCost(ROWS, 'BCIN-2', options)
    expect(cost.skills['qa-wdio-author']).toEqual({ usd: null, k: 0, n: 1, shared: 0 })
    expect(cost.skills['qa-test-plan']).toEqual({ usd: 4, k: 1, n: 1, shared: 0 })
    expect(cost.skills['qa-test-run']).toEqual({ usd: 14, k: 2, n: 2, shared: 1 })
    expect(cost.total).toEqual({ usd: 14, k: 2, n: 3, shared: 1 })
  })
})

describe('featureCost for all features', () => {
  it('counts each session once, so the total equals the session Spend of the New feature test skills', () => {
    const all = featureCost(ROWS, null, options)
    const spend = sessionSpend(ROWS)
    expect(all.total.usd).toBeCloseTo(spend.value, 6)
    expect([all.total.k, all.total.n]).toEqual([spend.k, spend.n])
    expect(all.total.shared).toBe(0)
  })
  // D1, owner 2026-11-22: a priced session (no complete cost-state) is spend for every skill.
  it('a priced session counts like a reported one, so the total still equals the session Spend', () => {
    const priced = session('pp', ['qa-test-plan'], ['BCIN-1'], 12, { status: 'priced', costSource: 'priced' })
    const rows = [...ROWS, priced]
    const all = featureCost(rows, null, options)
    const spend = sessionSpend(rows)
    expect(all.skills['qa-test-plan']).toMatchObject({ usd: 24.45, k: 3 })
    expect([all.total.usd, all.total.k, all.total.n]).toEqual([expect.closeTo(spend.value, 6), spend.k, spend.n])
  })
  it.each([[{ from: '2026-11-17' }],[{ feature: 'BCIN-1' }], [{ to: '2026-11-16' }]])('under the filter %j it still equals the session Spend', (filter) => {
    const all = featureCost(ROWS, null, { ...options, filter })
    const spend = sessionSpend(ROWS, filter)
    expect([all.total.usd ?? null, all.total.k, all.total.n]).toEqual([spend.value === null ? null : expect.closeTo(spend.value, 6), spend.k, spend.n])
  })
})
