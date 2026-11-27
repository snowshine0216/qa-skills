// The evidence panel for one plan (SPEC-unit-details §2.7, N1). Pure HTML from the plan bundle.
import { describe, expect, it } from 'vitest'
import { evidencePanel } from '../../../ui/js/render/evidencePanel.js'

const PLAN = 'qa-test-plan/BCIN-1-web'
const RUN = 'qa-test-run/BCIN-1-web/runs/20261101-0900'
const bundle = (patch = {}) => ({
  id: 'plan-scenario:BCIN-1-web:plan', kind: 'plan',
  header: { key: 'BCIN-1', title: 'Cancel <prompted> reports', folder: 'BCIN-1-web', status: 'approved', statusRaw: 'approved', date: '2026-10-30', caseCount: 3, hasFrozenDraft: true, freezeProvenance: null },
  coverage: { feature: 'BCIN-1', approved: 2, covered: 1, notCovered: ['TC-03'], drafted: 2, dropped: ['TC-02'], pending: 0, runsRead: 1, executed: 1, notExecuted: ['TC-03'] },
  plan: {
    folder: PLAN, planFile: `${PLAN}/test-plan.md`, briefing: `${PLAN}/briefing.md`, caseFiles: [`${PLAN}/cases/a.md`],
    frozen: { path: `${PLAN}/draft.frozen.md`, provenance: { kind: 'frozen at approval', frozenAt: '2026-10-30T09:10:00.000Z' } },
    records: [{ rowId: 'task-metric:qa-test-plan:p', path: `${PLAN}/metrics/plan_round_r1.json`, skill: 'qa-test-plan', taskType: 'plan_round', runId: 'BCIN-1-web', model: 'm', costUsd: 8.45, costSource: 'transcript', elapsedSeconds: 1, attempts: [] }],
    sessions: [{ file: `${PLAN}/receipts/session-claude-p1.json`, runtime: 'claude', sessionId: 'p1', model: 'claude-opus-5-5', costUsd: 8.45, startedAt: '2026-10-30T09:00:00.000Z', role: 'wrote the frozen draft' }],
  },
  runs: [{ folder: 'BCIN-1-web', run: '20261101-0900', ref: RUN, date: '2026-11-01', state: 'finished', unread: false, results: `${RUN}/test-results.md`, session: { receipts: [], laneBrief: null } }],
  ...patch,
})

describe('evidencePanel for a plan', () => {
  const html = evidencePanel(bundle())
  it('header: feature link, escaped title, folder, status and case count', () => {
    expect(html).toContain('Evidence · plan')
    expect(html).toContain('Cancel &lt;prompted&gt; reports')
    expect(html).toContain('folder BCIN-1-web')
    expect(html).toContain('approved')
    expect(html).toContain('3 cases')
  })
  it('coverage of the plan, with the ids not covered and dropped', () => {
    expect(html).toContain('<b>1</b> of <b>2</b> approved cases were in the frozen AI draft')
    expect(html).toContain('TC-03')
    expect(html).toContain('TC-02')
  })
  it('plan files as viewer buttons and the plan sessions with cost and role', () => {
    expect(html).toContain(`data-evidence-open="${PLAN}/test-plan.md"`)
    expect(html).toContain(`data-evidence-open="${PLAN}/draft.frozen.md"`)
    expect(html).toContain(`data-evidence-open="${PLAN}/briefing.md"`)
    expect(html).toContain(`data-evidence-open="${PLAN}/cases/a.md"`)
    expect(html).toContain('$8.45')
    expect(html).toContain('wrote the frozen draft')
    expect(html).toContain(`${PLAN}/metrics/plan_round_r1.json`)
  })
  it('each run of the feature with its report', () => {
    expect(html).toContain('20261101-0900')
    expect(html).toContain(`data-evidence-open="${RUN}/test-results.md"`)
  })
  it('no files, no sessions and no runs each say so', () => {
    const empty = evidencePanel(bundle({ plan: { folder: null, planFile: null, briefing: null, caseFiles: [], frozen: null, sessions: [] }, runs: [] }))
    expect(empty).toContain('No plan folder under output/qa-test-plan/BCIN-1-web/')
    expect(empty).toContain('No plan session was recorded')
    expect(empty).toContain('No run of BCIN-1 was found')
  })
})
