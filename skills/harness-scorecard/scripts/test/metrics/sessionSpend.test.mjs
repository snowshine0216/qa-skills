// A priced session total (D1, SPEC-verify-areview-cost §4.8) counts as spend wherever a reported one
// does, and is labelled priced: the session totals and the sessions list. (The usage join is gone since T40:
// run units link task-metric records, collector/settle/usage.mjs.)
import { describe, expect, it } from 'vitest'
import { totalMetricFor } from '../../lib/metrics/totals.mjs'
import { functionById } from '../../lib/metrics/functions.mjs'
import { TOKEN_STATUSES, hasSessionUsd } from '../../lib/metrics/sessionSpend.mjs'
import { costSessions } from '../../lib/ui/costSessions.mjs'
import { run1, sessionRow } from './costFixtures.mjs'

const priced = (row, usd) => ({ ...row, facts: { ...row.facts, status: 'priced', costUsd: usd, costSource: 'priced', rateAsOf: '2026-08-26' } })

// A priced session pays a function that reads sessions. Since T37 every function with skill keys reads task
// metrics, so the session rule is checked on a fake function with formal-verification's id (no task source) and
// qa-test-plan's key. Per-skill cost reads records only (cost.mjs), so no per-skill case is left here.
const REVIEW = run1('qa-test-plan', 'qa-test-plan/BCIN-2/r1')
const PLAN_FN = Object.freeze({ id: 'formal-verification', skills: ['plan'] })
const ctx = { sources: new Map([['usage', { status: 'ok' }]]) }

describe('hasSessionUsd', () => {
  it('reported and priced sessions have USD; tokens-only and not-covered do not', () => {
    expect(hasSessionUsd({ status: 'reported', costUsd: 1 })).toBe(true)
    expect(hasSessionUsd({ status: 'priced', costUsd: 2 })).toBe(true)
    expect(hasSessionUsd({ status: 'priced', costUsd: null })).toBe(false)
    expect(hasSessionUsd({ status: 'tokens-only', costUsd: null })).toBe(false)
    expect(TOKEN_STATUSES).toEqual(['reported', 'priced', 'tokens-only'])
  })
})

describe('priced sessions in the session totals', () => {
  it('cost.total counts a priced session and names how many were priced', () => {
    const rows = [sessionRow('a', [], { costUsd: 3, runs: REVIEW, date: '2026-11-21' }), priced(sessionRow('b', [], { status: 'not-covered', runs: REVIEW, date: '2026-11-21' }), 45)]
    expect(totalMetricFor('cost.total', PLAN_FN, [PLAN_FN])(rows, ctx)).toMatchObject({ state: 'ok', value: 48, k: 2, n: 2, pricedSessions: { sessions: 1, costUsd: 45 } })
  })
})

describe('priced sessions in the sessions list', () => {
  it('the Spend sessions list shows the priced cost and its source', () => {
    const session = priced(sessionRow('s1', [], { status: 'not-covered', runs: REVIEW, date: '2026-11-21' }), 45)
    const [member] = costSessions(functionById('new-feature-test'), [session], { filter: {} }).members
    expect(member).toMatchObject({ costUsd: 45, costSource: 'priced', costNote: null })
  })
})
