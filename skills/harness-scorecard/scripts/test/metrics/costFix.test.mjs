// Cost keys of the Automation fix tab (SPEC-verify-areview-cost §4.3, §4.4): fixareview and fixdirect
// both read fix.success, each restricted to its origin's rows. A qa-wdio-fix-jobs stamp inside an
// automation-review fix folder is that fix's run: it pays for fixareview, never fixdirect.
// fixareview is an adopted key (SPEC D6): its cost is the script_fix task-metric records; fixdirect still reads sessions.
import { describe, expect, it } from 'vitest'
import { METRIC_FUNCTIONS } from '../../lib/metrics/index.mjs'
import { catalogEntry } from '../../lib/metrics/catalog.mjs'
import { COST_SOURCES, fixRow, run1, sessionRow } from './costFixtures.mjs'
import { tm } from './taskMetricFixtures.mjs'

const ctx = { sources: COST_SOURCES }
const run = (id, rows) => METRIC_FUNCTIONS[id](rows, ctx)
const FIX_DIR = 'automation-review/afternoon/2026-11-21_0100/handoff/fix/tc-1'

describe('fixareview and fixdirect cost keys', () => {
  it('both reuse fix.success; fixareview needs taskmetrics where fixdirect needs usage', () => {
    expect(catalogEntry('cost.per-success:fixareview')).toMatchObject({ kind: 'ratio', requiredSources: ['github', 'taskmetrics'] })
    expect(catalogEntry('cost.per-success:fixdirect')).toMatchObject({ kind: 'ratio', requiredSources: ['github', 'usage'] })
  })
  it('each key counts only its origin\'s success units; fixareview adds its script_fix records, fixdirect its sessions', () => {
    const a = fixRow('A', { origin: 'areview' })
    const d = fixRow('D', { origin: 'direct', outcome: 'refailed' })
    const rows = [a, d, tm('fix-A', { type: 'script_fix', agentVerdict: 'draft-pr', costUsd: 4 }),
      sessionRow('s2', [d.id], { costUsd: 2, runs: run1('qa-wdio-fix-jobs', 'qa-wdio-fix-jobs/run-1') })]
    expect(run('cost.per-success:fixareview', rows)).toMatchObject({ value: 4, successes: 1, runs: 1 })
    expect(run('cost.per-run:fixdirect', rows)).toMatchObject({ value: 2, successes: 0, sessions: 1 })
    expect(run('cost.coverage:fixareview', rows)).toMatchObject({ k: 1, n: 1 })
  })
  it('a session in an automation-review fix folder pays nothing: fixareview reads records only, fixdirect never had it', () => {
    const a = fixRow('A', { origin: 'areview' })
    const session = sessionRow('s1', [a.id], { costUsd: 5, runs: [{ skill: 'automation-review-fix', runDir: FIX_DIR }, { skill: 'qa-wdio-fix-jobs', runDir: FIX_DIR }] })
    expect(run('cost.per-success:fixareview', [a, session])).toMatchObject({ state: 'unavailable', reason: 'NO_TASK_METRICS' })
    expect(run('cost.per-run:fixdirect', [a, session])).toMatchObject({ state: 'unavailable', reason: 'NO_ELIGIBLE_SESSIONS' })
  })
  it('a proposal-only fix is no success unit; its record is spend with no success', () => {
    const p = { ...fixRow('P', { origin: 'areview', outcome: 'open' }), facts: { ...fixRow('P', { origin: 'areview' }).facts, outcome: 'open', disposition: 'proposal-only' } }
    const rows = [p, tm('fix-P', { type: 'script_fix', agentVerdict: 'proposal-only', costUsd: 3 })]
    expect(run('cost.per-run:fixareview', rows)).toMatchObject({ value: 3, spendUsd: 3, successes: null })
    expect(run('cost.per-success:fixareview', rows)).toMatchObject({ state: 'unavailable', reason: 'NO_COVERED_SUCCESS', successes: 0 })
  })
})
