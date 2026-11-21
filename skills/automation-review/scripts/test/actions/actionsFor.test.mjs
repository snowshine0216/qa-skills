import { describe, expect, it } from 'vitest'
import { actionsFor } from '../../lib/actions/actionsFor.mjs'
import { approval, decidedCase, handResult } from '../handoff/fixtures.mjs'

const PLAN_ONLY = Object.freeze({ id: 'synth', handoff: { fix: { mode: 'plan-only' } } })
const DRAFT = Object.freeze({ id: 'synth', handoff: { fix: { mode: 'approved-draft', maxPerRun: 3 } } })
const JIRA_SET = Object.freeze({ ...DRAFT, handoff: { ...DRAFT.handoff, jira: { project: 'BCIN', issueType: 'Defect' } } })

const prod = decidedCase()
const script = decidedCase({ cls: 'SCRIPT', d: { couldBeProduct: false } })
const earlier = (kase, date = '2026-11-10') => kase.caseId.replace('synth:2026-11-18', `synth:${date}`)

const linked = (kase, mode = 'filed') => ({
  apiVersion: 'qa-review/v1', kind: 'Outcome', caseKey: kase.caseKey, settles: null, event: 'jira-linked',
  value: { jira: 'BCIN-1234', url: 'https://strategyagile.atlassian.net/browse/BCIN-1234', mode, commented: mode !== 'filed', approval: '2026-11-18T06:00:00Z', evidence: [] },
  observedAt: '2026-11-18T07:00:00Z', source: { kind: 'areview-file', ref: 's1' },
})

const opened = (kase, proposals = []) => ({
  apiVersion: 'qa-review/v1', kind: 'Outcome', caseKey: kase.caseKey, settles: null, event: 'fix-opened',
  value: { pr: 'https://github.com/mstr-kiai/web-dossier/pull/567', branch: 'areview/synth/TC1001_01', repo: 'web-dossier', specs: ['a.spec.js'], proposals, draft: true },
  observedAt: '2026-11-18T08:00:00Z', source: { kind: 'areview-fix', ref: 's2' },
})

const result = (status, at, reason) => ({ status, at, ...(reason ? { reason } : {}) })

const run = (kase, { hand = null, approvals = [], outcomes = [], results = {}, profile = DRAFT } = {}) =>
  actionsFor({ kase, hand, approvals, outcomes, results: { jira: null, fix: null, ...results }, profile })

const ticket = (kase, opts) => run(kase, opts).ticket
const fix = (kase, opts) => run(kase, opts).fix

describe('actionsFor: ticket.state (SPEC-actions F3 table)', () => {
  it.each([
    ['SCRIPT', script, {}, { state: 'not-needed' }],
    ['ENV', decidedCase({ cls: 'ENV' }), {}, { state: 'not-needed' }],
    ['POSSIBLE PROD, hand PASS', prod, { hand: handResult('PASS') }, { state: 'not-needed' }],
    ['POSSIBLE PROD, hand FAIL SCRIPT', prod, { hand: handResult('FAIL SCRIPT') }, { state: 'not-needed' }],
    ['POSSIBLE PROD, no hand verdict', prod, {}, { state: 'pending-hand' }],
    ['POSSIBLE PROD, hand BLOCKED (not conclusive)', prod, { hand: handResult('BLOCKED (login failed)') }, { state: 'pending-hand' }],
    ['hand FAIL PRODUCT, no approval', prod, { hand: handResult('FAIL PRODUCT') }, { state: 'awaiting-approval' }],
    ['an approval for diagnose only', prod, { hand: handResult('FAIL PRODUCT'), approvals: [approval(prod.caseId, 'diagnose')] }, { state: 'awaiting-approval' }],
    ['an approval of another TC', prod, { hand: handResult('FAIL PRODUCT'), approvals: [approval(`${prod.caseId}9`, 'jira')] }, { state: 'awaiting-approval' }],
    ['approved, handoff.jira not configured', prod, { hand: handResult('FAIL PRODUCT'), approvals: [approval(prod.caseId, 'jira')] }, { state: 'approved', reason: 'handoff.jira not configured' }],
    ['approved, handoff.jira configured', prod, { hand: handResult('FAIL PRODUCT'), approvals: [approval(prod.caseId, 'jira')], profile: JIRA_SET }, { state: 'approved' }],
    ['approved on an earlier run of the same open call (by caseKey)', prod, { hand: handResult('FAIL PRODUCT'), approvals: [approval(earlier(prod), 'jira')], profile: JIRA_SET }, { state: 'approved' }],
    ['an approval of a call older than the open-call window', prod, { hand: handResult('FAIL PRODUCT'), approvals: [approval(earlier(prod, '2026-10-01'), 'jira')] }, { state: 'awaiting-approval' }],
    ['filed (jira-linked outcome)', prod, { hand: handResult('FAIL PRODUCT'), outcomes: [linked(prod)] }, { state: 'filed', ref: 'BCIN-1234' }],
    ['linked to an existing ticket', prod, { hand: handResult('FAIL PRODUCT'), outcomes: [linked(prod, 'linked-existing')] }, { state: 'linked', ref: 'BCIN-1234' }],
    ['the last filing attempt failed', prod, { hand: handResult('FAIL PRODUCT'), approvals: [approval(prod.caseId, 'jira')], results: { jira: result('failed', '2026-11-18T07:00:00Z', 'jira-cli exit 2') } }, { state: 'failed', reason: 'jira-cli exit 2' }],
    ['an unreadable result file, no approval', prod, { hand: handResult('FAIL PRODUCT'), results: { jira: result('failed', null, 'unreadable result file') } }, { state: 'failed', reason: 'unreadable result file' }],
    ['an unreadable result file never outranks an approval', prod, { hand: handResult('FAIL PRODUCT'), approvals: [approval(prod.caseId, 'jira')], results: { jira: result('failed', null, 'unreadable result file') }, profile: JIRA_SET }, { state: 'approved' }],
    ['approved again after a failure', prod, { hand: handResult('FAIL PRODUCT'), approvals: [approval(prod.caseId, 'jira', { approvedAt: '2026-11-18T09:00:00Z' })], results: { jira: result('failed', '2026-11-18T07:00:00Z', 'x') }, profile: JIRA_SET }, { state: 'approved' }],
  ])('%s', (_, kase, opts, expected) => expect(ticket(kase, opts)).toEqual(expected))
})

describe('actionsFor: fix.state (SPEC-actions F3 table)', () => {
  it.each([
    ['ENV is never a fix candidate', decidedCase({ cls: 'ENV' }), {}, { state: 'not-needed' }],
    ['IMAGE', decidedCase({ cls: 'IMAGE' }), {}, { state: 'not-needed' }],
    ['unresolved POSSIBLE PROD', prod, {}, { state: 'not-needed' }],
    ['POSSIBLE PROD, hand FAIL PRODUCT', prod, { hand: handResult('FAIL PRODUCT') }, { state: 'not-needed' }],
    ['SCRIPT without a resolved spec', decidedCase({ cls: 'SCRIPT', spec: false, d: { couldBeProduct: false } }), {}, { state: 'not-needed', reason: 'SCRIPT without a resolved spec' }],
    ['SCRIPT that could be product', decidedCase({ cls: 'SCRIPT', d: { couldBeProduct: true, doubt: 'grid may be broken' } }), {}, { state: 'held', reason: 'grid may be broken' }],
    ['held even when approved', decidedCase({ cls: 'SCRIPT', d: { couldBeProduct: true } }), { approvals: [approval(script.caseId, 'fix')] }, { state: 'held', reason: 'could be product' }],
    ['SCRIPT with spec, build and error, no approval', script, {}, { state: 'awaiting-approval' }],
    ['POSSIBLE PROD whose hand verdict is FAIL SCRIPT', prod, { hand: handResult('FAIL SCRIPT') }, { state: 'awaiting-approval' }],
    ['a jira approval does not approve the fix', script, { approvals: [approval(script.caseId, 'jira')] }, { state: 'awaiting-approval' }],
    ['approved, approved-draft (session D picks it up)', script, { approvals: [approval(script.caseId, 'fix')] }, { state: 'approved' }],
    ['approved, plan-only (a person runs qa-wdio-fix)', script, { approvals: [approval(script.caseId, 'fix')], profile: PLAN_ONLY }, { state: 'approved', reason: 'plan-only' }],
    ['approved on an earlier run of the same open call', script, { approvals: [approval(earlier(script), 'fix')] }, { state: 'approved' }],
    ['proposal-only', script, { approvals: [approval(script.caseId, 'fix')], results: { fix: result('proposal-only', '2026-11-18T07:00:00Z', 'only assertion changes') } }, { state: 'proposal-only', reason: 'only assertion changes' }],
    ['the last fix attempt failed', script, { approvals: [approval(script.caseId, 'fix')], results: { fix: result('failed', '2026-11-18T07:00:00Z', 'local run red') } }, { state: 'failed', reason: 'local run red' }],
    ['a truncated result file, then a later approval → approved (retried)', script, { approvals: [approval(script.caseId, 'fix')], results: { fix: result('failed', null, 'unreadable result file handoff/fix/x.result.json') } }, { state: 'approved' }],
    ['approving again after proposal-only retries (R1)', script, { approvals: [approval(script.caseId, 'fix', { approvedAt: '2026-11-18T09:00:00Z' })], results: { fix: result('proposal-only', '2026-11-18T07:00:00Z', 'only assertion changes') } }, { state: 'approved' }],
    ['approving again retries', script, { approvals: [approval(script.caseId, 'fix', { approvedAt: '2026-11-18T09:00:00Z' })], results: { fix: result('failed', '2026-11-18T07:00:00Z', 'x') } }, { state: 'approved' }],
    ['draft PR with proposals left', script, { approvals: [approval(script.caseId, 'fix')], outcomes: [opened(script, [{ kind: 'assertion', summary: 'a' }, { kind: 'flag', flag: 'timeout_increased', summary: 'b' }])] }, { state: 'draft-pr', ref: 'https://github.com/mstr-kiai/web-dossier/pull/567', reason: '2 proposals left for the owner' }],
    ['draft PR without proposals', script, { outcomes: [opened(script)] }, { state: 'draft-pr', ref: 'https://github.com/mstr-kiai/web-dossier/pull/567' }],
  ])('%s', (_, kase, opts, expected) => expect(fix(kase, opts)).toEqual(expected))

  it('an outcome of another TC is not this case\'s', () => {
    const other = { ...opened(script), caseKey: 'wdio-jenkins:Cluster_WDIO:TC9' }
    expect(fix(script, { outcomes: [other] })).toEqual({ state: 'awaiting-approval' })
  })

  it('never derives fixed (reserved for the scorecard)', () => {
    expect(fix(script, { outcomes: [{ ...opened(script), event: 'fix-green', value: { pr: 'x' } }] }).state).toBe('awaiting-approval')
  })

  it('does not mutate its inputs', () => {
    const approvals = Object.freeze([Object.freeze(approval(script.caseId, 'fix'))])
    expect(() => run(Object.freeze(script), { approvals })).not.toThrow()
  })
})

// Reviewer #5: a successful attempt whose outcome was not recorded (appendOutcomes failed) is settled by its
// result file: filed / linked / draft-pr with the ref and "outcome not recorded", never approved (ready) again.
describe('actionsFor: a successful result without its outcome is settled', () => {
  const approved = (kind, kase) => [approval(kase.caseId, kind)]
  const filedResult = (status, ref) => ({ status, at: '2099-01-01T00:00:00Z', ref })

  it.each([['filed'], ['linked']])('ticket %s result newer than the approval → settled with its ref, outcome not recorded', (status) => {
    expect(ticket(prod, { hand: handResult('FAIL PRODUCT'), approvals: approved('jira', prod), results: { jira: filedResult(status, 'BCIN-77') }, profile: JIRA_SET }))
      .toEqual({ state: status, ref: 'BCIN-77', reason: 'outcome not recorded' })
  })

  it('fix draft-pr result newer than the approval → draft-pr, ref, outcome not recorded', () => {
    expect(fix(script, { approvals: approved('fix', script), results: { fix: filedResult('draft-pr', 'https://github.com/mstr-kiai/web-dossier/pull/9') } }))
      .toEqual({ state: 'draft-pr', ref: 'https://github.com/mstr-kiai/web-dossier/pull/9', reason: 'outcome not recorded' })
  })
})

// Checkpoint F O1: a later run (its hand verdict outside handWindowDays, or the TC reclassified) still shows the filed
// ticket / the open PR: the facts of a success are looked up before the verdict and class gates.
describe('actionsFor: a filed ticket or an opened PR outranks the verdict and class gates (O1)', () => {
  it('ticket: POSSIBLE PROD without a hand verdict but a jira-linked outcome → filed with the key, not pending-hand', () => {
    expect(ticket(prod, { outcomes: [linked(prod)] })).toEqual({ state: 'filed', ref: 'BCIN-1234' })
  })

  it('ticket: a TC reclassified SCRIPT on the later run still shows the linked ticket', () => {
    expect(ticket(script, { outcomes: [linked(script, 'linked-existing')] })).toEqual({ state: 'linked', ref: 'BCIN-1234' })
  })

  it('ticket: a filed result newer than the approval, no hand verdict on this run → filed, outcome not recorded', () => {
    const results = { jira: { status: 'filed', at: '2099-01-01T00:00:00Z', ref: 'BCIN-77' } }
    expect(ticket(prod, { approvals: [approval(prod.caseId, 'jira')], results })).toEqual({ state: 'filed', ref: 'BCIN-77', reason: 'outcome not recorded' })
  })

  it('fix: a POSSIBLE PROD without its hand FAIL SCRIPT on this run but a fix-opened outcome → draft-pr', () => {
    expect(fix(prod, { outcomes: [opened(prod)] })).toEqual({ state: 'draft-pr', ref: 'https://github.com/mstr-kiai/web-dossier/pull/567' })
  })

  it('fix: a SCRIPT now held (could be product) with an open draft PR → draft-pr', () => {
    const held = decidedCase({ cls: 'SCRIPT', d: { couldBeProduct: true } })
    expect(fix(held, { outcomes: [opened(held)] }).state).toBe('draft-pr')
  })
})
