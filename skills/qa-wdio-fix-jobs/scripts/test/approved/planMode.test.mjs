// ADR 0055: the approved-draft plan gate. Only locator / interaction-step changes are implemented;
// assertion changes, deletes and config changes are refused and belong in `proposals`.
import { describe, expect, it } from 'vitest'
import {
  APPROVED_DRAFT, approvalBindingErrors, approvedDraftApprovalErrors, inScope, planModeErrors, proposalsErrors,
} from '../../lib/approved/planMode.mjs'

const SPEC = 'tests/wdio/specs/feature/example.spec.js'
const CASE = 'afternoon:2026-11-19:wdio-jenkins:Menubar:TC85654'

const approval = (extra = {}) => ({
  mode: APPROVED_DRAFT, areview_run: '/data/output/automation-review/afternoon/2026-11-19', case_id: CASE,
  approved_at: '2026-11-20T09:00:00Z', ...extra,
})

const plan = (authorization = {}, proposals = []) => ({
  version: 'qa-wdio-fix-plan/v1',
  authorization: { config_path: '', spec_paths: [SPEC], declared_changes: [{ path: SPEC, action: 'modify' }], ...authorization },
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
      expect.stringMatching(/declared_changes\[1\]: tests\/wdio\/specs\/feature\/old\.spec\.js is not a selected spec/),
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

// Reviewer #4: approved-draft changes only the selected specs and page objects; the plan is bound to its case.
describe('approved-draft scope and binding', () => {
  it('refuses a declared path that is neither a selected spec nor a page object', () => {
    const errors = planModeErrors(plan({
      spec_paths: [SPEC],
      declared_changes: [{ path: SPEC, action: 'modify' }, { path: 'tests/wdio/pageObjects/Menu.js', action: 'modify' }, { path: 'tests/wdio/wdio.conf.ts', action: 'modify' }, { path: 'tests/wdio/package.json', action: 'modify' }, { path: 'tests/wdio/specs/other.spec.js', action: 'create' }],
    }))
    expect(errors).toEqual([
      expect.stringMatching(/tests\/wdio\/wdio\.conf\.ts is not a selected spec or a page object/),
      expect.stringMatching(/tests\/wdio\/package\.json is not a selected spec or a page object/),
      expect.stringMatching(/tests\/wdio\/specs\/other\.spec\.js is not a selected spec or a page object/),
    ])
  })

  it('binds the approval to the case and its run', () => {
    expect(approvalBindingErrors(approval(), { caseId: CASE, runDir: '/data/output/automation-review/afternoon/2026-11-19' })).toEqual([])
    expect(approvalBindingErrors(approval(), { caseId: `${CASE}_2`, runDir: '/x' })).toEqual([
      expect.stringMatching(/approval\.case_id must be/), expect.stringMatching(/approval\.areview_run must be/),
    ])
  })
})

// Checkpoint F M6: a listed spec path is in scope only under tests/wdio/specs/ as .js / .ts, without a .. segment;
// page objects only under tests/wdio/pageObjects/.
describe('inScope', () => {
  const scoped = (specPaths, path) => inScope({ spec_paths: specPaths })(path)

  it('accepts a listed spec under tests/wdio/specs/ and a page object', () => {
    expect(scoped([SPEC], SPEC)).toBe(true)
    expect(scoped(['tests/wdio/specs/a/b.ts'], 'tests/wdio/specs/a/b.ts')).toBe(true)
    expect(scoped([SPEC], 'tests/wdio/pageObjects/Menu.js')).toBe(true)
  })

  it('refuses a listed path outside tests/wdio/specs/, of another type or with a .. segment', () => {
    for (const path of ['tests/wdio/wdio.conf.ts', 'tests/wdio/scripts/spec-architecture/check.spec.js', 'tests/wdio/config/x.spec.js',
      'tests/wdio/specs/a/data.json', 'tests/wdio/specs/../scripts/x.spec.js', 'tests/wdio/specs/a/../../package.json',
      '/tests/wdio/specs/a.spec.js', 'tests/wdio/specs/a\\b.spec.js', 'tests/wdio/specs//a.spec.js']) {
      expect(scoped([path], path), path).toBe(false)
    }
  })

  it('refuses a page-object path with a .. segment or outside tests/wdio/pageObjects/', () => {
    expect(scoped([SPEC], 'tests/wdio/pageObjects/../scripts/x.js')).toBe(false)
    expect(scoped([SPEC], 'tests/wdio/pageObjectsX/Menu.js')).toBe(false)
  })
})
