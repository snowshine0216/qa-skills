// A priced session total (D1, SPEC-verify-areview-cost §4.8) counts as spend wherever a reported one
// does, and is labelled priced: the session totals, the usage join and the sessions list.
import { describe, expect, it } from 'vitest'
import { attachUsage } from '../../lib/collector/settle/usage.mjs'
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
