// ADR 0055: the approved-draft plan gate. Only locator / interaction-step changes are implemented;
// assertion changes, deletes and config changes are refused and belong in `proposals`.
import { describe, expect, it } from 'vitest'
import {
  APPROVED_DRAFT, approvedDraftApprovalErrors, planModeErrors, proposalsErrors,
} from '../../lib/approved/planMode.mjs'

const SPEC = 'tests/wdio/specs/feature/example.spec.js'
const CASE = 'afternoon:2026-11-19:wdio-jenkins:Menubar:TC85654'

const approval = (extra = {}) => ({
  mode: APPROVED_DRAFT, areview_run: '/data/output/automation-review/afternoon/2026-11-19', case_id: CASE,
  approved_at: '2026-11-20T09:00:00Z', ...extra,
})

const plan = (authorization = {}, proposals = []) => ({
  version: 'qa-wdio-fix-plan/v1',
  authorization: { config_path: '', declared_changes: [{ path: SPEC, action: 'modify' }], ...authorization },
  proposals,
  approval: approval(),
})

describe('approvedDraftApprovalErrors', () => {
  it('accepts the automation-review approval reference', () => {
    expect(approvedDraftApprovalErrors(approval())).toEqual([])
  })

  it('refuses a human approval block (digests) in approved-draft mode', () => {
    const human = { approved: true, approved_at: '2026-11-20T09:00:00Z', authorization_digest: 'sha256:x', human_plan_sha256: 'sha256:y', reuse_digest: 'sha256:z' }
    expect(approvedDraftApprovalErrors(human)).toEqual([expect.stringMatching(/approval has invalid fields/)])
  })

  it('names each bad field', () => {
    const errors = approvedDraftApprovalErrors(approval({ mode: 'implement', areview_run: 'relative/run', case_id: 'TC1', approved_at: 'yesterday' }))
    expect(errors).toEqual([
      expect.stringMatching(/approval.mode must be approved-draft/),
      expect.stringMatching(/approval.areview_run must be an absolute/),
      expect.stringMatching(/approval.case_id must be an automation-review caseId/),
      expect.stringMatching(/approval.approved_at must be/),
    ])
  })
})

describe('planModeErrors', () => {
  it('accepts a locator / interaction-step plan with proposals', () => {
    const proposals = [{ kind: 'assertion', summary: 'expect 3 items instead of 2' }, { kind: 'flagged', flag: 'timeout_increased', summary: 'raise the menu wait' }]
    expect(planModeErrors(plan({}, proposals))).toEqual([])
  })

  it('refuses every assertion_changes entry: assertion changes are proposals only', () => {
    const change = { tc: 'TC85654', path: SPEC, flags: [], before: 'a', after: 'b', reason: 'r' }
    expect(planModeErrors(plan({ assertion_changes: [change] }))).toEqual([
      expect.stringMatching(/assertion_changes\[0\].*approved-draft implements no assertion or flagged change; record it in proposals/),
    ])
  })

  it('accepts an empty assertion_changes list', () => {
    expect(planModeErrors(plan({ assertion_changes: [] }))).toEqual([])
  })

  it('refuses deletes and config changes', () => {
    const errors = planModeErrors(plan({ config_path: 'tests/wdio/config/a.xml', declared_changes: [{ path: SPEC, action: 'modify' }, { path: 'tests/wdio/specs/feature/old.spec.js', action: 'delete' }] }))
    expect(errors).toEqual([
      expect.stringMatching(/config_path must be empty/),
      expect.stringMatching(/declared_changes\[1\] deletes/),
    ])
  })

  it('requires the proposals list', () => {
    const { proposals, ...rest } = plan()
    expect(planModeErrors(rest)).toEqual([expect.stringMatching(/proposals must be an array/)])
  })
})

describe('proposalsErrors', () => {
  it('checks kind, flag and summary', () => {
    expect(proposalsErrors([
      { kind: 'retry', summary: 'x' },
      { kind: 'flagged', summary: 'x' },
      { kind: 'flagged', flag: 'made_up', summary: 'x' },
      { kind: 'assertion', summary: ' ' },
      { kind: 'other', summary: 'x', extra: 1 },
    ])).toEqual([
      expect.stringMatching(/proposals\[0\].kind must be one of assertion, flagged, other/),
      expect.stringMatching(/proposals\[1\].flag must name a safety-scan flag/),
      expect.stringMatching(/proposals\[2\].flag must name a safety-scan flag/),
      expect.stringMatching(/proposals\[3\].summary must be non-empty/),
      expect.stringMatching(/proposals\[4\] has invalid fields/),
    ])
  })
})
