// Cost keys of the Automation fix tab (SPEC-verify-areview-cost §4.3, §4.4): fixareview and fixdirect
// both read fix.success, each restricted to its origin's rows. A qa-wdio-fix-jobs stamp inside an
// automation-review fix folder is that fix's run: it pays for fixareview, never fixdirect.
import { describe, expect, it } from 'vitest'
import { METRIC_FUNCTIONS } from '../../lib/metrics/index.mjs'
import { catalogEntry } from '../../lib/metrics/catalog.mjs'
import { COST_SOURCES, fixRow, run1, sessionRow } from './costFixtures.mjs'

const ctx = { sources: new Map([...COST_SOURCES, ['areview-fix', { status: 'ok' }]]) }
const run = (id, rows) => METRIC_FUNCTIONS[id](rows, ctx)
const FIX_DIR = 'automation-review/afternoon/2026-11-21_0100/handoff/fix/tc-1'

describe('fixareview and fixdirect cost keys', () => {
  it('both reuse fix.success', () => {
    expect(catalogEntry('cost.per-success:fixareview')).toMatchObject({ kind: 'ratio', requiredSources: ['github', 'usage'] })
    expect(catalogEntry('cost.per-success:fixdirect')).toMatchObject({ kind: 'ratio', requiredSources: ['github', 'usage'] })
  })
  it('each key counts only its origin\'s success units', () => {
    const a = fixRow('A', { origin: 'areview' })
    const d = fixRow('D', { origin: 'direct', outcome: 'refailed' })
    const rows = [a, d,
      sessionRow('s1', [a.id], { costUsd: 4, runs: run1('automation-review-fix', FIX_DIR) }),
      sessionRow('s2', [d.id], { costUsd: 2, runs: run1('qa-wdio-fix-jobs', 'qa-wdio-fix-jobs/run-1') })]
    expect(run('cost.per-success:fixareview', rows)).toMatchObject({ value: 4, successes: 1, sessions: 1 })
    expect(run('cost.per-run:fixdirect', rows)).toMatchObject({ value: 2, successes: 0, sessions: 1 })
    expect(run('cost.coverage:fixareview', rows)).toMatchObject({ k: 1, n: 1 })
  })
  it('a qa-wdio-fix-jobs stamp in an automation-review fix folder pays for fixareview, not fixdirect', () => {
    const a = fixRow('A', { origin: 'areview' })
    const session = sessionRow('s1', [a.id], { costUsd: 5, runs: [{ skill: 'automation-review-fix', runDir: FIX_DIR }, { skill: 'qa-wdio-fix-jobs', runDir: FIX_DIR }] })
    const caseOnly = sessionRow('s2', [a.id], { costUsd: 1, runs: run1('qa-wdio-fix-jobs', FIX_DIR) })
    expect(run('cost.per-success:fixareview', [a, session, caseOnly])).toMatchObject({ value: 6, successes: 1, sessions: 2, runs: 1 })
    expect(run('cost.per-run:fixdirect', [a, session, caseOnly])).toMatchObject({ state: 'unavailable', reason: 'NO_ELIGIBLE_SESSIONS' })
  })
  it('a proposal-only fix is no success unit; its session is spend with no success', () => {
    const p = { ...fixRow('P', { origin: 'areview', outcome: 'open' }), facts: { ...fixRow('P', { origin: 'areview' }).facts, outcome: 'open', disposition: 'proposal-only' } }
    const rows = [p, sessionRow('s1', [p.id], { costUsd: 3, runs: run1('automation-review-fix', FIX_DIR) })]
    expect(run('cost.per-run:fixareview', rows)).toMatchObject({ value: 3, spendUsd: 3, successes: 0 })
  })
})
