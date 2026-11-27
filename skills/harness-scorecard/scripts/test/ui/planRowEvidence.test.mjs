// Evidence for one plan (SPEC-unit-details §2.7, N1): the plan row behind "Plans that reached
// approval" → its folder files, status, case counts, plan sessions and the runs of its feature.
// Pure: real values in, real values out.
import { describe, expect, it } from 'vitest'
import { bundleScope, evidenceBundle, evidenceTarget } from '../../lib/ui/evidenceBundle.mjs'
import { planRowBundle } from '../../lib/ui/planRowEvidence.mjs'
import { tm } from '../metrics/taskMetricFixtures.mjs'

const PLAN = 'qa-test-plan/BCIN-1-web'
const RUN = 'qa-test-run/BCIN-1-web/runs/20261101-0900'
const planRow = {
  id: 'plan-scenario:BCIN-1-web:plan', lane: 'plan-scenario', date: '2026-10-30', project: 'BCIN', corrections: [],
  facts: { kind: 'plan', key: 'BCIN-1', folder: 'BCIN-1-web', status: 'approved', statusRaw: 'approved', caseCount: 3, hasFrozenDraft: true, freezeProvenance: null },
}
const scenario = (caseId, facts = {}) => ({
  id: `plan-scenario:BCIN-1-web:scenario:${caseId}`, lane: 'plan-scenario', date: '2026-10-30',
  facts: { kind: 'scenario', key: 'BCIN-1', folder: 'BCIN-1-web', caseId, title: caseId, inDraft: true, inApproved: true, planApproved: true, ...facts },
})
const feature = { id: 'feature:BCIN-1', lane: 'feature', date: '2026-10-01', facts: { summary: 'Cancel prompted reports' } }
const runRow = { id: 'run-finding:BCIN-1-web:20261101-0900:run', lane: 'run-finding', date: '2026-11-01', model: 'claude-opus-5-5', facts: { kind: 'run', feature: 'BCIN-1-web', run: '20261101-0900', planKey: 'BCIN-1', runState: 'finished' } }
const usage = { id: 'session-usage:claude:p1', lane: 'session-usage', facts: { runtime: 'claude', sessionId: 'p1', costUsd: 8.45, primaryModel: 'claude-opus-5-5', firstStartedAt: '2026-10-30T09:00:00.000Z', lastEndedAt: '2026-10-30T09:30:00.000Z', attribution: { rowIds: [planRow.id] } } }
// The task-metric records (SPEC-records-only T39) of the plan row's folder and of the run.
const record = (row, ref) => ({ ...row, model: 'claude-opus-5-5', source: { ...row.source, kind: 'taskmetrics', ref } })
const planRecord = record(tm('plan_round:BCIN-1-web:r1', { skill: 'qa-test-plan', type: 'plan_round', runId: 'BCIN-1-web', jiraKey: 'BCIN-1', costUsd: 8.45 }), `${PLAN}/metrics/plan_round_BCIN-1-web_r1.json`)
const runRecord = record(tm('test_run:20261101-0900', { skill: 'qa-test-run', type: 'test_run', runId: '20261101-0900', jiraKey: 'BCIN-1', costUsd: 99.13 }), `${RUN}/metrics/test_run.json`)
const ROWS = [planRow, scenario('TC-01'), scenario('TC-02', { inApproved: false }), scenario('TC-03', { inDraft: false }), feature, runRow, usage, planRecord, runRecord]

const LISTING = Object.freeze({
  featureKey: 'BCIN-1',
  plan: {
    folder: PLAN, planFile: `${PLAN}/test-plan.md`, caseFiles: [`${PLAN}/cases/a.md`], cases: [], briefing: `${PLAN}/briefing.md`, caseText: null,
    frozen: { path: `${PLAN}/draft.frozen.md`, provenance: { kind: 'frozen at approval', source: 'test-plan.md', frozenAt: '2026-10-30T09:10:00.000Z' } },
    receipts: [{ file: `${PLAN}/receipts/session-claude-p1.json`, runtime: 'claude', sessionId: 'p1', startedAt: '2026-10-30T09:00:00.000Z', endedAt: '2026-10-30T09:30:00.000Z' }],
  },
  runs: [{
    folder: 'BCIN-1-web', run: '20261101-0900', ref: RUN, hasResults: true, issues: [], issueAudits: [], excluded: [], evidence: [], laneBrief: null,
    caseAudits: [{ tc: 'TC-01', title: 'TC-01', file: `${RUN}/audit/cases/TC-01.md`, result: 'pass' }],
    receipts: [{ file: `${RUN}/receipts/session-claude-r1.json`, runtime: 'claude', sessionId: 'r1' }],
  }],
})

describe('a plan row is an evidence target', () => {
  it('scope: the feature key, the plan row’s own folder and the ledger run folders', () => {
    expect(evidenceTarget(ROWS, planRow.id)).toEqual({ ok: true, row: planRow })
    expect(bundleScope(planRow, ROWS)).toEqual({ featureKey: 'BCIN-1', planFolder: 'BCIN-1-web', runFolders: ['BCIN-1-web'], caseId: null })
  })
  it('evidenceBundle hands a plan row to the plan bundle', () => {
    expect(evidenceBundle(planRow, ROWS, LISTING)).toEqual(planRowBundle(planRow, ROWS, LISTING))
  })
})

describe('planRowBundle', () => {
  const bundle = planRowBundle(planRow, ROWS, LISTING)
  it('header: the feature, its title, the plan status and case count', () => {
    expect(bundle).toMatchObject({ id: planRow.id, kind: 'plan' })
    expect(bundle.header).toMatchObject({ key: 'BCIN-1', title: 'Cancel prompted reports', folder: 'BCIN-1-web', status: 'approved', statusRaw: 'approved', date: '2026-10-30', caseCount: 3 })
  })
  it('coverage: approved, covered, not covered, drafted and dropped cases of this plan folder', () => {
    expect(bundle.coverage).toMatchObject({ approved: 2, covered: 1, notCovered: ['TC-03'], drafted: 2, dropped: ['TC-02'], runsRead: 1, executed: 1 })
  })
  it('plan files: test-plan.md, the frozen draft, the briefing and the case files, plus the plan sessions (cost on the records, T41)', () => {
    expect(bundle.plan).toMatchObject({ folder: PLAN, planFile: `${PLAN}/test-plan.md`, briefing: `${PLAN}/briefing.md`, caseFiles: [`${PLAN}/cases/a.md`] })
    expect(bundle.plan.frozen.path).toBe(`${PLAN}/draft.frozen.md`)
    expect(bundle.plan.sessions.map((s) => [s.sessionId, s.costUsd, s.role])).toEqual([['p1', null, 'wrote the frozen draft']])
    expect(bundle.plan.records.map((r) => [r.path, r.costUsd])).toEqual([[`${PLAN}/metrics/plan_round_BCIN-1-web_r1.json`, 8.45]])
  })
  it('runs: each run of the feature with date, state, its report and session', () => {
    expect(bundle.runs).toEqual([{
      folder: 'BCIN-1-web', run: '20261101-0900', ref: RUN, date: '2026-11-01', state: 'finished', unread: false, results: `${RUN}/test-results.md`,
      session: { receipts: [expect.objectContaining({ sessionId: 'r1', model: 'claude-opus-5-5' })], laneBrief: null },
      records: [expect.objectContaining({ path: `${RUN}/metrics/test_run.json`, costUsd: 99.13 })],
    }])
  })
  it('no listing: empty files, sessions and runs; the plan records still come from the ledger', () => {
    const empty = planRowBundle(planRow, ROWS, null)
    expect(empty.plan).toMatchObject({ folder: null, planFile: null, frozen: null, caseFiles: [], sessions: [] })
    expect(empty.plan.records.map((r) => r.path)).toEqual([`${PLAN}/metrics/plan_round_BCIN-1-web_r1.json`])
    expect(empty.runs).toEqual([])
  })
})
