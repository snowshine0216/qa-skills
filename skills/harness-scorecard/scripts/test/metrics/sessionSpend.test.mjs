// A priced session total (D1, SPEC-verify-areview-cost §4.8) counts as spend wherever a reported one
// does, and is labelled priced: cost totals, per-skill cost, the usage join and the sessions list.
import { describe, expect, it } from 'vitest'
import { attachUsage } from '../../lib/collector/settle/usage.mjs'
import { computeOne } from '../../lib/metrics/compute.mjs'
import { functionById } from '../../lib/metrics/functions.mjs'
import { TOKEN_STATUSES, hasSessionUsd } from '../../lib/metrics/sessionSpend.mjs'
import { costSessions } from '../../lib/ui/costSessions.mjs'
import { COST_SOURCES, run1, sessionRow } from './costFixtures.mjs'

const source = { kind: 'test', ref: 'test', hash: null, readAt: '2026-11-16T00:00:00Z' }
const receipts = [...COST_SOURCES.keys(), 'jira'].map((sourceId) => ({ sourceId, status: 'ok', startedAt: '2026-11-16T00:00:00Z', finishedAt: '2026-11-16T00:00:01Z', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null }))
const run = (id, rows) => computeOne(id, rows, { receipts, asOf: '2026-11-30' })
const priced = (row, usd) => ({ ...row, facts: { ...row.facts, status: 'priced', costUsd: usd, costSource: 'priced', rateAsOf: '2026-08-26' } })

// A priced session pays a function that reads sessions: qa-test-plan is New feature test's. (Automation review and
// RTT verify are adopted skills that read task metrics, SPEC D6.)
const REVIEW = run1('qa-test-plan', 'qa-test-plan/BCIN-2/r1')

describe('hasSessionUsd', () => {
  it('reported and priced sessions have USD; tokens-only and not-covered do not', () => {
    expect(hasSessionUsd({ status: 'reported', costUsd: 1 })).toBe(true)
    expect(hasSessionUsd({ status: 'priced', costUsd: 2 })).toBe(true)
    expect(hasSessionUsd({ status: 'priced', costUsd: null })).toBe(false)
    expect(hasSessionUsd({ status: 'tokens-only', costUsd: null })).toBe(false)
    expect(TOKEN_STATUSES).toEqual(['reported', 'priced', 'tokens-only'])
  })
})

describe('priced sessions in the cost metrics', () => {
  it('cost.total counts a priced session and names how many were priced', () => {
    const rows = [sessionRow('a', [], { costUsd: 3, runs: REVIEW, date: '2026-11-21' }), priced(sessionRow('b', [], { status: 'not-covered', runs: REVIEW, date: '2026-11-21' }), 45)]
    expect(run('cost.total:new-feature-test', rows)).toMatchObject({ state: 'ok', value: 48, k: 2, n: 2, pricedSessions: { sessions: 1, costUsd: 45 } })
  })

  it('cost.per-success counts a priced session as spend and says so in its notes', () => {
    const plan = { id: 'plan-scenario:BCIN-152:plan', lane: 'plan-scenario', date: '2026-11-17', project: 'BCIN', view: null, job: null, model: null, source, facts: { kind: 'plan', status: 'approved', key: 'BCIN-152' }, corrections: [], verdictOverride: null }
    const session = priced(sessionRow('s1', [plan.id], { status: 'not-covered', runs: run1('qa-test-plan', 'qa-test-plan/BCIN-152/r1'), date: '2026-11-17' }), 7)
    expect(run('cost.per-success:plan', [plan, session])).toMatchObject({ state: 'ok', value: 7, notes: { pricedSessions: 1 } })
    expect(run('cost.coverage:plan', [plan, session])).toMatchObject({ k: 1, n: 1 })
  })
})

describe('priced sessions in the usage join and the sessions list', () => {
  it('a run row paid by a priced session alone reads covered, with its cost', () => {
    const fix = { id: 'fix:direct:TC1', lane: 'fix', date: '2026-11-21', project: null, view: null, job: null, model: null, source: { kind: 'fixjobs-run', ref: 'qa-wdio-fix-jobs/r1/events/x.json', hash: null, readAt: 't' }, facts: { outcome: 'green' } }
    const session = priced(sessionRow('s1', [], { status: 'not-covered', runs: run1('qa-wdio-fix-jobs', 'qa-wdio-fix-jobs/r1'), date: '2026-11-21' }), 4)
    const out = attachUsage([fix, session]).find((r) => r.id === fix.id)
    expect(out.facts.usage).toMatchObject({ covered: true, costUsd: 4, tokensOnly: false })
  })

  it('the Spend sessions list shows the priced cost and its source', () => {
    const session = priced(sessionRow('s1', [], { status: 'not-covered', runs: REVIEW, date: '2026-11-21' }), 45)
    const [member] = costSessions(functionById('new-feature-test'), [session], { filter: {} }).members
    expect(member).toMatchObject({ costUsd: 45, costSource: 'priced', costNote: null })
  })
})
