// Evidence for one plan case (SPEC-data-accuracy §4.9): ledger rows + a folder listing → why the
// case counts, covered vs not covered for its feature, the runs that executed it and the plan
// sessions. Pure: real values in, real values out.
import { describe, expect, it } from 'vitest'
import { bundleScope, evidenceBundle, evidenceTarget } from '../../lib/ui/evidenceBundle.mjs'
import { planScenarioBundle } from '../../lib/ui/planEvidence.mjs'
import { attempt, tm } from '../metrics/taskMetricFixtures.mjs'

const PLAN = 'qa-test-plan/BCIN-1'
const RUN = 'qa-test-run/BCIN-1/runs/20261101-0900'
const RUN2 = 'qa-test-run/BCIN-1/runs/20261105-1000'

const scenario = (caseId, facts = {}) => ({
  id: `plan-scenario:BCIN-1:scenario:${caseId}`, lane: 'plan-scenario', date: '2026-10-30', project: 'BCIN',
  source: { kind: 'qa-test-plan', ref: `${PLAN}/draft.frozen.md` },
  facts: { kind: 'scenario', key: 'BCIN-1', folder: 'BCIN-1', caseId, title: `Case ${caseId}`, inDraft: true, inApproved: true, planApproved: true, matchedBy: 'id', matchUnclear: false, ...facts },
})
const planRow = { id: 'plan-scenario:BCIN-1:plan', lane: 'plan-scenario', date: '2026-10-30', facts: { kind: 'plan', key: 'BCIN-1', folder: 'BCIN-1', status: 'approved', statusRaw: 'approved' } }
const SCENARIOS = [
  scenario('TC-01'),
  scenario('TC-02', { inApproved: false, matchedBy: null }),
  scenario('TC-03', { inDraft: false, matchedBy: null }),
  scenario('TC-04', { inDraft: false, matchedBy: null }),
  scenario('TC-05'),
]
const otherFeature = { ...scenario('TC-01'), id: 'plan-scenario:BCIN-2:scenario:TC-01', facts: { ...scenario('TC-01').facts, key: 'BCIN-2', folder: 'BCIN-2' } }
const issue = { id: `run-finding:BCIN-1:20261101-0900:I-01`, lane: 'run-finding', date: '2026-11-01', facts: { kind: 'finding', feature: 'BCIN-1', run: '20261101-0900', planKey: 'BCIN-1', issueId: 'I-01', findingId: 'I-01', title: 'Cancel breaks', cases: ['TC-01'], sourceRef: `${RUN}/findings/issues/I-01.md` } }
const runRow = { id: 'run-finding:BCIN-1:20261101-0900:run', lane: 'run-finding', date: '2026-11-01', model: 'claude-opus-5-5', facts: { kind: 'run', feature: 'BCIN-1', run: '20261101-0900', planKey: 'BCIN-1', runState: 'finished' } }
// T41: stored session-usage rows are never read (their model differs to prove it); the plan record gives the model.
const usage = (id, facts) => ({ id: `session-usage:claude:${id}`, lane: 'session-usage', model: 'claude-sonnet-5', facts: { runtime: 'claude', sessionId: id, costUsd: 8.5, primaryModel: 'claude-sonnet-5', ...facts } })
const planUsage = usage('p1', { firstStartedAt: '2026-10-30T09:00:00.000Z', lastEndedAt: '2026-10-30T09:30:00.000Z', attribution: { rowIds: ['plan-scenario:BCIN-1:plan', 'plan-scenario:BCIN-1:scenario:TC-01'] } })
const reviseUsage = usage('p2', { costUsd: 4, firstStartedAt: '2026-11-02T09:00:00.000Z', lastEndedAt: '2026-11-02T10:00:00.000Z', attribution: { rowIds: ['plan-scenario:BCIN-1:scenario:TC-03'] } })
const unrelated = usage('x9', { attribution: { rowIds: ['plan-scenario:BCIN-10:plan'] } })
// The task-metric records (SPEC-records-only T39): the plan folder's round (both sessions' cost) and the run's record.
const record = (row, ref) => ({ ...row, model: 'claude-opus-5-5', source: { ...row.source, kind: 'taskmetrics', ref } })
const planRecord = record(tm('plan_round:BCIN-1:r1', { skill: 'qa-test-plan', type: 'plan_round', runId: 'BCIN-1', jiraKey: 'BCIN-1', attempts: [attempt(1, 'session', 8.5), attempt(2, 'session', 4)] }), `${PLAN}/metrics/plan_round_BCIN-1_r1.json`)
const runRecord = record(tm('test_run:20261101-0900', { skill: 'qa-test-run', type: 'test_run', runId: '20261101-0900', jiraKey: 'BCIN-1', costUsd: 99.13 }), `${RUN}/metrics/test_run_20261101-0900.json`)
const ROWS = [planRow, ...SCENARIOS, otherFeature, issue, runRow, planUsage, reviseUsage, unrelated, planRecord, runRecord]

const run = (over = {}) => ({
  folder: 'BCIN-1', run: '20261101-0900', ref: RUN, hasResults: true, issues: [], issueAudits: [], excluded: [],
  caseAudits: [
    { tc: 'TC-01', title: 'Case TC-01', file: `${RUN}/audit/cases/TC-01.md`, result: 'pass' },
    { tc: 'TC-03', title: 'Case TC-03', file: `${RUN}/audit/cases/TC-03.md`, result: 'blocked' },
    { tc: 'TC-05', title: 'Case TC-05', file: `${RUN}/audit/cases/TC-05.md`, result: 'not run' },
  ],
  evidence: [`${RUN}/evidence/TC-01-a.png`, `${RUN}/evidence/TC-010-b.png`, `${RUN}/evidence/TC-03-c.png`],
  receipts: [{ file: `${RUN}/receipts/session-claude-r1.json`, runtime: 'claude', sessionId: 'r1', startedAt: null, endedAt: null }],
  laneBrief: `${RUN}/work/lane-brief.md`, ...over,
})
const LISTING = Object.freeze({
  featureKey: 'BCIN-1',
  plan: {
    folder: PLAN, caseFiles: [`${PLAN}/cases/functional.md`], cases: [], briefing: `${PLAN}/briefing.md`,
    frozen: { path: `${PLAN}/draft.frozen.md`, provenance: { kind: 'frozen at approval', source: 'test-plan.md', frozenAt: '2026-10-30T09:10:00.000Z' } },
    receipts: [{ file: `${PLAN}/receipts/session-claude-p1.json`, runtime: 'claude', sessionId: 'p1', startedAt: '2026-10-30T09:00:00.000Z', endedAt: '2026-10-30T09:30:00.000Z' }],
    caseText: { draft: { file: `${PLAN}/draft.frozen.md`, excerpt: '- TC-01 [P0] Case TC-01' }, approved: { file: `${PLAN}/cases/functional.md`, excerpt: '##### TC-01 [P0] Case TC-01\n1. Step' } },
  },
  runs: [
    run({ run: '20261105-1000', ref: RUN2, caseAudits: [], evidence: [], receipts: [] }),
    run(),
    { folder: 'BCIN-1-web', run: '20261020-old', ref: 'qa-test-run/BCIN-1-web/runs/20261020-old', hasResults: false, issues: [], issueAudits: [], caseAudits: [], excluded: [], evidence: [], receipts: [], laneBrief: null },
  ],
})
const bundleOf = (caseId, listing = LISTING) => planScenarioBundle(SCENARIOS.find((s) => s.facts.caseId === caseId), ROWS, listing)

describe('evidence target and scope for a plan case', () => {
  it('a plan scenario is an evidence target, and so is its plan row (SPEC-unit-details §2.7)', () => {
    expect(evidenceTarget(ROWS, SCENARIOS[0].id)).toEqual({ ok: true, row: SCENARIOS[0] })
    expect(evidenceTarget(ROWS, planRow.id)).toEqual({ ok: true, row: planRow })
  })
  it('scope: the plan key, the ledger run folders and the case id', () => {
    expect(bundleScope(SCENARIOS[0], ROWS)).toEqual({ featureKey: 'BCIN-1', planFolder: 'BCIN-1', runFolders: ['BCIN-1'], caseId: 'TC-01' })
    expect(bundleScope(issue, ROWS).caseId).toBeNull()
  })
  it('evidenceBundle hands a plan scenario to the plan bundle', () => {
    expect(evidenceBundle(SCENARIOS[0], ROWS, LISTING)).toEqual(bundleOf('TC-01'))
  })
})

describe('planScenarioBundle: header', () => {
  it('names the case and gives its standing in both plan rates with the metric reasons', () => {
    const { id, kind, header } = bundleOf('TC-01')
    expect(id).toBe(SCENARIOS[0].id)
    expect(kind).toBe('scenario')
    expect(header).toMatchObject({ key: 'TC-01', title: 'Case TC-01', feature: 'BCIN-1', folder: 'BCIN-1', planStatus: 'approved', inDraft: true, inApproved: true, matchedBy: 'id' })
    expect(header.precision).toEqual({ hit: true, reason: { code: 'case-kept', text: 'in the AI draft and kept in the approved plan (matched by id)' } })
    expect(header.recall).toEqual({ hit: true, reason: { code: 'case-in-draft', text: 'in the approved plan and the AI draft (matched by id)' } })
  })
  it('a case only in the approved plan is a recall miss and outside precision', () => {
    const { header } = bundleOf('TC-03')
    expect(header.precision).toBeNull()
    expect(header.recall).toEqual({ hit: false, reason: { code: 'case-added', text: 'in the approved plan, not in the frozen AI draft (added in review or a later revision)' } })
  })
  it('a case dropped from the approved plan is a precision miss and outside recall', () => {
    const { header } = bundleOf('TC-02')
    expect(header.precision.hit).toBe(false)
    expect(header.recall).toBeNull()
  })
})

describe('planScenarioBundle: coverage of the feature', () => {
  it('counts approved cases the draft covered and lists the ones it did not, and the dropped ones', () => {
    expect(bundleOf('TC-01').coverage).toMatchObject({
      feature: 'BCIN-1', approved: 4, covered: 2, notCovered: ['TC-03', 'TC-04'], drafted: 3, dropped: ['TC-02'], pending: 0,
    })
  })
  it('counts approved cases a read run has a case audit for, and lists the ones no run executed', () => {
    expect(bundleOf('TC-01').coverage).toMatchObject({ runsRead: 2, executed: 2, notExecuted: ['TC-04', 'TC-05'] })
  })
  it('a case audit whose result is "not run" does not count as executed', () => {
    const { runs } = bundleOf('TC-05')
    expect(runs.find((r) => r.run === '20261101-0900')).toMatchObject({ executed: false, audit: { file: `${RUN}/audit/cases/TC-05.md`, heading: 'Case TC-05', result: 'not run' } })
  })
  it('a plan not approved yet: drafted cases are pending and nothing is approved', () => {
    const pendingRows = [scenario('TC-01', { planApproved: false, inApproved: null })]
    expect(planScenarioBundle(pendingRows[0], pendingRows, LISTING).coverage).toMatchObject({ approved: 0, covered: 0, notCovered: [], drafted: 1, pending: 1 })
  })
  it('only this feature’s cases count', () => {
    expect(bundleOf('TC-01').coverage.approved).toBe(4)
  })
})

describe('planScenarioBundle: plan section', () => {
  it('the case text in the frozen draft and the approved plan, the briefing and the frozen draft', () => {
    const { plan } = bundleOf('TC-01')
    expect(plan.folder).toBe(PLAN)
    expect(plan.frozen).toEqual(LISTING.plan.frozen)
    expect(plan.briefing).toBe(`${PLAN}/briefing.md`)
    expect(plan.draftCase).toEqual(LISTING.plan.caseText.draft)
    expect(plan.approvedCase).toEqual(LISTING.plan.caseText.approved)
  })
  it('sessions: the plan folder\'s receipts, oldest first, cost not recorded (it is on the records) and the one that wrote the frozen draft; no transcript location', () => {
    const { sessions } = bundleOf('TC-01').plan
    expect(sessions.map((s) => [s.sessionId, s.file, s.costUsd, s.role])).toEqual([
      ['p1', `${PLAN}/receipts/session-claude-p1.json`, null, 'wrote the frozen draft'],
    ])
    expect(sessions[0]).toMatchObject({ runtime: 'claude', model: 'claude-opus-5-5', startedAt: '2026-10-30T09:00:00.000Z' })
    expect(sessions[0]).not.toHaveProperty('transcript')
  })
  it('records: the task-metric records of the plan folder, with their paths and attempts (the revise session p2 is the second attempt)', () => {
    const { records } = bundleOf('TC-01').plan
    expect(records.map((r) => [r.path, r.costUsd, r.attempts.map((a) => a.costUsd)])).toEqual([[`${PLAN}/metrics/plan_round_BCIN-1_r1.json`, 12.5, [8.5, 4]]])
  })
  it('no listing: empty plan, no case text, no receipt session; the records still come from the ledger', () => {
    const { plan } = bundleOf('TC-01', { featureKey: 'BCIN-1', plan: null, runs: [] })
    expect(plan).toMatchObject({ folder: null, frozen: null, briefing: null, draftCase: null, approvedCase: null })
    expect(plan.sessions).toEqual([])
    expect(plan.records.map((r) => r.path)).toEqual([`${PLAN}/metrics/plan_round_BCIN-1_r1.json`])
  })
})

describe('planScenarioBundle: runs', () => {
  it('each read run says whether it executed the case, with the case audit, its screenshots and the issues naming the case; executing runs first', () => {
    const { runs } = bundleOf('TC-01')
    expect(runs.map((r) => [r.run, r.executed, r.unread])).toEqual([['20261101-0900', true, false], ['20261105-1000', false, false], ['20261020-old', false, true]])
    expect(runs[0].audit).toEqual({ file: `${RUN}/audit/cases/TC-01.md`, heading: 'Case TC-01', result: 'pass' })
    expect(runs[0].shots).toEqual([`${RUN}/evidence/TC-01-a.png`])
    expect(runs[0].issues).toEqual([{ issueId: 'I-01', title: 'Cancel breaks', file: `${RUN}/findings/issues/I-01.md` }])
    expect(runs[0]).toMatchObject({ results: `${RUN}/test-results.md`, date: '2026-11-01', state: 'finished' })
    expect(runs[0].session.receipts[0]).toMatchObject({ sessionId: 'r1', model: 'claude-opus-5-5' })
    expect(runs[0].session.laneBrief).toBe(`${RUN}/work/lane-brief.md`)
    expect(runs[0].records.map((r) => [r.path, r.costUsd])).toEqual([[`${RUN}/metrics/test_run_20261101-0900.json`, 99.13]])
    expect(runs[1]).toMatchObject({ audit: null, shots: [], issues: [], records: [] })
  })
})
