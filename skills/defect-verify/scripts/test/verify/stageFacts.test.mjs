import { describe, it, expect } from 'vitest'
import { stageFactsOf } from '../../lib/verify/stageFacts.mjs'

const T = (s) => `2026-11-24T${s}.000Z`
const stage = (name, lifecycle, s) => ({ kind: 'stage', stage: name, lifecycle, ts: T(s) })

// Shapes copied from the real BCIN-10936 / BCFR-6572 run folders (values shortened).
const inclusion = {
  schema: 'build-inclusion/check/v1', key: 'BCFR-6572', nextAction: 'WAITING_FOR_BUILD',
  target: { label: 'env PQ2SM', env: 'PQ2SM', container: '11.6.1200.0162' },
  prs: [{ url: 'https://github.com/o/server/pull/15375', action: 'WAITING_FOR_BUILD' }, { url: 'https://github.com/o/server/pull/2' }],
}
const cases = {
  key: 'BCIN-10936', approvedBy: 'human (chat)',
  cases: [{ id: 'TC-01', action: 'run' }, { id: 'TC-02', action: 'run' }, { id: 'TC-03', action: 'skip' }],
}
const results = {
  key: 'BCIN-10936', verdict: 'pass', screenshots: ['02-a.png'],
  cases: [{ id: 'TC-01', verdict: 'pass' }, { id: 'TC-02', verdict: 'failed' }, { id: 'TC-03', verdict: 'blocked' }, { id: 'TC-04', verdict: 'pass' }],
}
const apply = {
  key: 'BCIN-10936', verdict: 'pass', confirmed: true, outcome: 'applied', exitCode: 0,
  plan: [{ kind: 'label', args: ['issue', 'edit', 'BCIN-10936', '--label', 'ai-verify-pass'] }, { kind: 'close', args: [], transition: { id: '31' } }],
  transition: { id: '31', name: 'Resolve', to: 'Done' },
}
const receipt = { issue: 'BCFR-6572', commentId: '1105694', apiReadback: 'verified' }
const trace = [stage('build-inclusion', 'open', '01:00:00'), stage('build-inclusion', 'close', '01:01:00'),
  stage('build-inclusion', 'open', '01:02:00'), stage('build-inclusion', 'close', '01:03:00')]

const NULL_FACTS = {
  linked_prs: null, inclusion_next_action: null, inclusion_checks: null, inclusion_build: null, install_app: null,
  inclusion_fallback: null, inclusion_original_next_action: null,
  cases_planned: null, cases_approved: null, case_plan_revisions: null,
  cases_passed: null, cases_failed: null, cases_blocked: null, screenshots: null,
  verdict_proposed: null, verdict_corrected: null, comment_posted: null, comment_id: null,
  label_applied: null, transition: null, not_testable_category: null, blocked_reason: null, blocked_category: null, awaiting_owner: null, owner_notified: null,
}

describe('stageFactsOf', () => {
  it('every fact is null when no artifact is present', () => {
    expect(stageFactsOf({})).toEqual(NULL_FACTS)
  })

  it('reads every fact from the artifacts a full run writes', () => {
    const facts = stageFactsOf({ inclusion, cases, results, apply, receipt, trace, screenshotFiles: 5 })
    expect(facts).toEqual({
      linked_prs: 2, inclusion_next_action: 'WAITING_FOR_BUILD', inclusion_checks: 2, inclusion_build: '11.6.1200.0162', install_app: 0,
      inclusion_fallback: 0, inclusion_original_next_action: null,
      cases_planned: 3, cases_approved: 2, case_plan_revisions: null,
      cases_passed: 2, cases_failed: 1, cases_blocked: 1, screenshots: 5,
      verdict_proposed: 'pass', verdict_corrected: 0, comment_posted: 1, comment_id: '1105694',
      label_applied: 1, transition: 'closed', not_testable_category: null, blocked_reason: null, blocked_category: null, awaiting_owner: 0, owner_notified: null,
    })
  })

  it('facts are flat: strings, numbers or null only', () => {
    const facts = stageFactsOf({ inclusion, cases, results, apply, receipt, trace, screenshotFiles: 0 })
    expect(Object.values(facts).every((v) => v === null || typeof v === 'string' || typeof v === 'number')).toBe(true)
  })

  it('INSTALL_APP is install_app 1; an untraced inclusion still counts one check', () => {
    expect(stageFactsOf({ inclusion: { ...inclusion, nextAction: 'INSTALL_APP' } })).toMatchObject({ install_app: 1, inclusion_checks: 1 })
  })

  it('a fallback re-check (inclusion-original.json beside inclusion.json) is inclusion_fallback 1 with the original next action (P3.4)', () => {
    const original = { ...inclusion, nextAction: 'AWAIT_ENV_UPGRADE' }
    expect(stageFactsOf({ inclusion: { ...inclusion, nextAction: 'VERIFY' }, inclusionOriginal: original }))
      .toMatchObject({ inclusion_fallback: 1, inclusion_next_action: 'VERIFY', inclusion_original_next_action: 'AWAIT_ENV_UPGRADE' })
    expect(stageFactsOf({ inclusion, inclusionOriginal: { key: 'X' } })).toMatchObject({ inclusion_fallback: 1, inclusion_original_next_action: null })
  })

  it('without inclusion.json the fallback facts are null, even when an original exists', () => {
    expect(stageFactsOf({ inclusionOriginal: inclusion })).toMatchObject({ inclusion_fallback: null, inclusion_original_next_action: null })
  })

  it('a corrected verdict (apply differs from results) is verdict_corrected 1', () => {
    expect(stageFactsOf({ results, apply: { ...apply, verdict: 'failed', transition: null } })).toMatchObject({ verdict_proposed: 'pass', verdict_corrected: 1, transition: 'none' })
  })

  it('a planned or failed apply applied no label; a failed close is transition failed', () => {
    expect(stageFactsOf({ apply: { ...apply, outcome: 'planned' } })).toMatchObject({ label_applied: 0, transition: 'none' })
    expect(stageFactsOf({ apply: { ...apply, outcome: 'failed', exitCode: 3 } })).toMatchObject({ label_applied: 0, transition: 'failed' })
  })

  it('reports no transition for a label-only pass even when the label write fails', () => {
    const labelOnly = { ...apply, plan: apply.plan.slice(0, 1), transition: null }
    expect(stageFactsOf({ apply: labelOnly })).toMatchObject({ label_applied: 1, transition: 'none' })
    expect(stageFactsOf({ apply: { ...labelOnly, outcome: 'failed', exitCode: 3 } }))
      .toMatchObject({ label_applied: 0, transition: 'none' })
  })

  it('still reports a failed close lookup when no plan could be built', () => {
    const unresolved = { ...apply, plan: null, transition: null, outcome: 'failed', exitCode: 3 }
    expect(stageFactsOf({ apply: unresolved })).toMatchObject({ label_applied: 0, transition: 'failed' })
  })

  it('a field the artifact lacks is null, never guessed', () => {
    const facts = stageFactsOf({ inclusion: { key: 'X' }, cases: { key: 'X' }, results: { key: 'X' }, apply: { key: 'X' }, receipt: { issue: 'X' } })
    expect(facts).toMatchObject({
      linked_prs: null, inclusion_next_action: null, inclusion_build: null, install_app: null,
      cases_planned: null, cases_approved: null, cases_passed: null, verdict_proposed: null, verdict_corrected: null,
      comment_posted: 0, comment_id: null, label_applied: null, transition: null,
    })
  })

  it('without approval in cases.json the approved count is null; revisions come from the file when it holds them', () => {
    const { approvedBy: _a, ...unapproved } = cases
    expect(stageFactsOf({ cases: { ...unapproved, revisions: 2 } })).toMatchObject({ cases_planned: 3, cases_approved: null, case_plan_revisions: 2 })
  })

  it('screenshots fall back to results.json when the folder holds none', () => {
    expect(stageFactsOf({ results, screenshotFiles: 0 }).screenshots).toBe(1)
    expect(stageFactsOf({ results: { ...results, screenshots: undefined }, screenshotFiles: 0 }).screenshots).toBeNull()
  })
})

describe('stageFactsOf not_testable_category (V3.5)', () => {
  it('reads results.json not_testable.category', () => {
    const r = { verdict: 'not-testable', not_testable: { category: 'needs-hardware', reason: 'a USB scanner' } }
    expect(stageFactsOf({ results: r }).not_testable_category).toBe('needs-hardware')
  })
  it('is null without the object or with an empty category', () => {
    expect(stageFactsOf({ results: { verdict: 'pass' } }).not_testable_category).toBeNull()
    expect(stageFactsOf({ results: { not_testable: { category: '' } } }).not_testable_category).toBeNull()
  })
})

describe('stageFactsOf blocked_category (the scorecard Why blocked group)', () => {
  it('records a known blocked.category; an unknown or absent one is null', () => {
    expect(stageFactsOf({ results: { verdict: 'blocked', blocked: { category: 'feature-flag', reason: 'x' } } }).blocked_category).toBe('feature-flag')
    expect(stageFactsOf({ results: { blocked: { category: 'flaky', reason: 'x' } } }).blocked_category).toBeNull()
    expect(stageFactsOf({ results: { verdict: 'pass' } }).blocked_category).toBeNull()
  })
})

describe('stageFactsOf blocked_reason (V1.3 Next step "unblock: <reason>")', () => {
  it('reads results.json blocked.reason, trimmed', () => {
    expect(stageFactsOf({ results: { verdict: 'blocked', blocked: { reason: '  no QA_ENV_PQ2SM credentials ', workarounds: [] } } }).blocked_reason)
      .toBe('no QA_ENV_PQ2SM credentials')
  })
  it('truncates a long reason to 80 characters, ending in an ellipsis', () => {
    const reason = stageFactsOf({ results: { blocked: { reason: 'x'.repeat(200) } } }).blocked_reason
    expect(reason).toHaveLength(80)
    expect(reason.endsWith('…')).toBe(true)
  })
  it('is null without a blocked object or with an empty reason', () => {
    expect(stageFactsOf({ results: { verdict: 'pass' } }).blocked_reason).toBeNull()
    expect(stageFactsOf({ results: { blocked: { reason: '' } } }).blocked_reason).toBeNull()
  })
})

describe('stageFactsOf awaiting_owner and owner_notified (V4.1, V4.5)', () => {
  const open = { key: 'BCIN-1', verdict: 'pass', outcome: 'applied', plan: [{ kind: 'label' }], transition: null, awaiting_owner: true }
  it('awaiting_owner is 1 when apply.json says so, else 0; null without apply.json', () => {
    expect(stageFactsOf({ apply: open }).awaiting_owner).toBe(1)
    expect(stageFactsOf({ apply: { ...open, awaiting_owner: undefined } }).awaiting_owner).toBe(0)
    expect(stageFactsOf({}).awaiting_owner).toBeNull()
  })
  it('owner_notified reads notify.json notified as 0/1; null without it', () => {
    expect(stageFactsOf({ apply: open, notify: { notified: true } }).owner_notified).toBe(1)
    expect(stageFactsOf({ apply: open, notify: { notified: false, reason: 'no TEAMS_WEBHOOK_URL' } }).owner_notified).toBe(0)
    expect(stageFactsOf({ apply: open }).owner_notified).toBeNull()
  })
})
