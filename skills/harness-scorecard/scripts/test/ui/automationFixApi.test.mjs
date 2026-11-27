// The Automation fix tab's payload (SPEC-verify-areview-cost §4.3, D3, D7): /api/functions →
// automation-fix with the fix metrics, both cost keys, counts by origin, the fix episodes (proposal
// reason, PR matched by GitHub) and Cost by step. Pure: apiResponse over an in-memory ledger.
import { describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { COST_STEP_VIEWS } from '../../lib/ui/costStepViews.mjs'
import { recAttempt, recStep, recordRow } from './recordRows.mjs'

const AS_OF = '2026-11-30'
const source = (ref = 't', kind = 't') => ({ kind, ref, hash: null, readAt: '2026-11-16T00:00:00Z' })
const row = (lane, id, date, facts, extra = {}) => ({ id: `${lane}:${id}`, lane, date, project: 'BCIN', view: null, job: 'JOB', model: null, source: source(), facts, corrections: [], verdictOverride: null, ...extra })
const receipts = ['jira', 'github', 'qa-wdio-fix-jobs', 'areview-fix', 'usage']
  .map((sourceId) => ({ sourceId, status: 'ok', startedAt: 'a', finishedAt: '2026-11-16T00:00:00Z', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null }))
const FIX_DIR = 'automation-review/afternoon/2026-11-21_0100/handoff/fix/tc-g'

const direct = (tc, date, facts) => row('fix', `direct:${tc}:${date}`, date, { origin: 'direct', tc, step: 'handed', outcome: 'open', pr: null, prs: [], ...facts })
const areview = (tc, date, facts, corrections = []) => row('fix', `areview:${tc}:${date}`, date,
  { origin: 'areview', tc, step: 'handed', outcome: 'open', pr: null, prs: [], disposition: null, ...facts }, { source: source(FIX_DIR, 'areview-fix'), corrections })
const reason = (text) => [{ id: 'c1', rowId: 'x', field: 'facts.proposalReasonGiven', to: true, reason: text, actor: 'owner', at: '2026-11-25T00:00:00Z' }]

const rows = [
  direct('A_01', '2026-11-10', { step: 'merged', outcome: 'green', pr: 'o/r#1', prs: ['o/r#1'], mergedAt: '2026-11-12', prSource: 'github-match' }),
  direct('B_01', '2026-11-11', { step: 'pr', pr: 'o/r#2', prs: ['o/r#2'], prSource: 'recorded' }),
  direct('C_01', '2026-11-12', { outcome: 'abandoned', disposition: 'no-code' }),
  areview('G_01', '2026-11-21', { disposition: 'draft-pr', step: 'merged', outcome: 'pending-window', pr: 'o/r#3', prs: ['o/r#3'], mergedAt: '2026-11-24' }),
  areview('H_01', '2026-11-21', { disposition: 'failed', outcome: 'abandoned' }),
  areview('J_01', '2026-11-21', { disposition: 'proposal-only', proposalReasonGiven: true }, reason('needs a product decision')),
  areview('K_01', '2026-11-22', { disposition: 'proposal-only' }),
  row('fix', 'grok:Z_01:2026-11-10', '2026-11-10', { origin: 'grok', tc: 'Z_01', step: 'merged', outcome: 'green', pr: 'o/r#9', prs: ['o/r#9'] }),
]
const fnOf = (extra = [], query = '') => apiResponse('/api/functions', new URLSearchParams(query), { rows: [...rows, ...extra], receipts }, AS_OF)
  .body.functions.find((f) => f.id === 'automation-fix')

describe('/api/functions → automation-fix', () => {
  const fn = fnOf()

  it('comes right after Automation review with the fix metrics, both cost keys and the merge turnaround', () => {
    const ids = apiResponse('/api/functions', new URLSearchParams(), { rows, receipts }, AS_OF).body.functions.map((f) => f.id)
    expect(ids.indexOf('automation-fix')).toBe(ids.indexOf('automation-review') + 1)
    expect(fn.name).toBe('Automation fix')
    expect(fn.metrics.map((m) => m.metricId)).toEqual(['fix.success', 'fix.precision', 'fix.false-fix', 'fix.unauthorized'])
    expect(fn.skills.map((s) => s.key)).toEqual(['fixareview', 'fixdirect'])
    expect(fn.turnaround.map((t) => t.metricId)).toEqual(['turnaround.fix-merge'])
    expect(fn.totals.cost.metricId).toBe('cost.total:automation-fix')
  })

  it('fix.success leaves the proposal-only fixes out and counts them apart', () => {
    expect(fn.metrics[0]).toMatchObject({ k: 1, n: 3, proposalOnly: 2 })
  })

  it('counts: fixes attempted, PRs opened, merged and proposal only, by origin; the reasons sit beside the proposal count', () => {
    const counts = Object.fromEntries(fn.counts.map((c) => [c.id, c]))
    expect(Object.keys(counts)).toEqual(['fixes-attempted', 'fix-prs-opened', 'fixes-merged', 'fix-proposal-only'])
    expect(counts['fixes-attempted']).toMatchObject({ value: 7, parts: { direct: 3, areview: 4 } })
    expect(counts['fix-prs-opened']).toMatchObject({ value: 3, parts: { direct: 2, areview: 1 } })
    expect(counts['fixes-merged']).toMatchObject({ value: 2, parts: { direct: 1, areview: 1 } })
    expect(counts['fix-proposal-only']).toMatchObject({ value: 2, parts: { withReason: 1 }, reasons: [{ tc: 'J_01', reason: 'needs a product decision' }] })
  })

  it('counts follow the span', () => {
    const counts = Object.fromEntries(fnOf([], 'from=2026-11-20').counts.map((c) => [c.id, c]))
    expect(counts['fixes-attempted']).toMatchObject({ value: 4, parts: { direct: 0, areview: 4 } })
  })

  it('lists every fix episode newest first with its ending, PR (and how it was found), outcome and proposal reason', () => {
    expect(fn.fixes.map((f) => f.tc)).toEqual(['K_01', 'G_01', 'H_01', 'J_01', 'C_01', 'B_01', 'A_01'])
    const byTc = Object.fromEntries(fn.fixes.map((f) => [f.tc, f]))
    expect(byTc.A_01).toMatchObject({ origin: 'direct', pr: 'o/r#1', prSource: 'github-match', outcome: 'green', ending: null, rowId: 'fix:direct:A_01:2026-11-10' })
    expect(byTc.G_01).toMatchObject({ origin: 'areview', ending: 'draft-pr', outcome: 'pending-window' })
    expect(byTc.J_01).toMatchObject({ ending: 'proposal-only', proposalReason: 'needs a product decision' })
    expect(byTc.K_01).toMatchObject({ ending: 'proposal-only', proposalReason: null })
  })

  it('carries Cost by step over both fix skills\' records, a flat step view', () => {
    expect(COST_STEP_VIEWS['automation-fix']).toEqual({})
    const DIRECT_DIR = 'qa-wdio-fix-jobs/2026-11-21-grid'
    const records = [
      recordRow({ skill: 'automation-review', taskType: 'script_fix', runDir: FIX_DIR, steps: null, attempts: [recAttempt(1, 'fix', 1.5, { startedAt: '2026-11-21T02:00:00Z' })] }),
      recordRow({ skill: 'qa-wdio-fix-jobs', taskType: 'wdio_fix_run', runDir: DIRECT_DIR, steps: [recStep('(not recorded)', 0.5, { ai: null, wall: null })], startedAt: '2026-11-21T03:00:00Z', source: 'backfill' }),
    ]
    const { costSteps } = fnOf(records)
    expect(costSteps.runs.map((r) => r.runDir).sort()).toEqual([FIX_DIR, DIRECT_DIR])
    expect(costSteps.steps.map((s) => [s.name, s.runs, s.usd])).toEqual([['(not recorded)', 2, 2]])
  })
})

describe('/api/breakdown by fix origin', () => {
  it('splits fix.success into direct and automation-review fixes', () => {
    const { status, body } = apiResponse('/api/breakdown', new URLSearchParams('metric=fix.success&dim=origin'), { rows, receipts }, AS_OF)
    expect(status).toBe(200)
    expect(Object.fromEntries(body.groups.map((g) => [g.key, [g.result.k, g.result.n]]))).toEqual({ direct: [1, 2], areview: [0, 1] })
  })
})

