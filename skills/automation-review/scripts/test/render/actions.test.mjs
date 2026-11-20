import { describe, expect, it } from 'vitest'
import { actionCellHtml, actionsRowHtml, approveCommand, fixLabel, ticketLabel } from '../../lib/render/actions.mjs'

const RUN = 'output/automation-review/synth/2026-11-18'
const CASE = 'synth:2026-11-18:wdio-jenkins:Cluster_WDIO:TC1001_01'
const PR = 'https://github.com/mstr-kiai/web-dossier/pull/567'
const NN = { state: 'not-needed' }
const kase = (ticket, fix, over = {}) => ({ caseId: CASE, tcId: 'TC1001_01', indicators: { ticket, fix, evidence: null, ...over } })
const card = (...cases) => ({ cases })

describe('short labels (SPEC-actions "Where it shows")', () => {
  it.each([
    [NN, null],
    [{ state: 'pending-hand' }, 'ticket: pending hand check'],
    [{ state: 'awaiting-approval' }, 'ticket: awaiting approval'],
    [{ state: 'approved', reason: 'handoff.jira not configured' }, 'ticket: approved'],
    [{ state: 'filed', ref: 'BCIN-1234' }, 'ticket: BCIN-1234'],
    [{ state: 'linked', ref: 'BCIN-1234' }, 'ticket: BCIN-1234 (linked)'],
    [{ state: 'failed', reason: 'x' }, 'ticket: failed'],
  ])('ticket %j → %s', (t, label) => expect(ticketLabel(t)).toBe(label))

  it.each([
    [NN, null],
    [{ state: 'held', reason: 'doubt' }, 'fix: held — doubt'],
    [{ state: 'awaiting-approval' }, 'fix: awaiting approval'],
    [{ state: 'approved' }, 'fix: approved'],
    [{ state: 'approved', reason: 'plan-only' }, 'fix: approved (plan-only)'],
    [{ state: 'proposal-only', reason: 'r' }, 'fix: proposals only'],
    [{ state: 'draft-pr', ref: PR }, 'fix: draft PR #567'],
    [{ state: 'failed', reason: 'r' }, 'fix: failed'],
    [{ state: 'fixed' }, 'fix: fixed'],
  ])('fix %j → %s', (f, label) => expect(fixLabel(f)).toBe(label))
})

describe('Action cell', () => {
  it('a dash when neither is needed (or no indicators)', () => {
    expect(actionCellHtml(card(kase(NN, NN)))).toBe('—')
    expect(actionCellHtml(card({ caseId: CASE, tcId: 'TC1' }))).toBe('—')
  })

  it('links the Jira key to the Jira host and the PR to GitHub only', () => {
    expect(actionCellHtml(card(kase({ state: 'filed', ref: 'BCIN-1234' }, { state: 'draft-pr', ref: PR }))))
      .toBe('ticket: <a href="https://strategyagile.atlassian.net/browse/BCIN-1234" target="_blank">BCIN-1234</a>; fix: <a href="https://github.com/mstr-kiai/web-dossier/pull/567" target="_blank">draft PR #567</a>')
  })

  it('never links a PR outside GitHub or a ref that is not a Jira key, and escapes', () => {
    const html = actionCellHtml(card(kase({ state: 'filed', ref: '<b>x</b>' }, { state: 'draft-pr', ref: 'https://evil.test/pull/1' })))
    expect(html).not.toContain('<a ')
    expect(html).toContain('ticket: &lt;b&gt;x&lt;/b&gt;')
  })

  it('a multi-TC card names the TC before each case\'s labels', () => {
    const two = card(kase({ state: 'awaiting-approval' }, NN), { ...kase(NN, { state: 'held', reason: 'd' }), tcId: 'TC1001_02' }, { ...kase(NN, NN), tcId: 'TC1001_03' })
    expect(actionCellHtml(two)).toBe('TC1001_01: ticket: awaiting approval; TC1001_02: fix: held — doubt')
  })
})

describe('approve command and card Actions row', () => {
  it('the exact approve command to copy', () => {
    expect(approveCommand(RUN, CASE, 'fix')).toBe(`bash skills/automation-review/scripts/run.sh approve --run ${RUN} --case ${CASE} --for fix --note "<owner words>"`)
  })

  it('shows the labels with their reasons, the evidence path and the approve command for an awaiting state', () => {
    const html = actionsRowHtml(card(kase({ state: 'awaiting-approval' }, { state: 'approved', reason: 'plan-only' }, { evidence: 'hand/synth-tc1001-01/REPRO.md' })), RUN)
    expect(html).toBe([
      '<tr><th>Actions</th><td>ticket: awaiting approval · fix: approved (plan-only)',
      '<br>Evidence: <code>hand/synth-tc1001-01/REPRO.md</code>',
      `<br>Approve: <code>bash skills/automation-review/scripts/run.sh approve --run ${RUN} --case ${CASE} --for jira --note &quot;&lt;owner words&gt;&quot;</code></td></tr>`,
    ].join(''))
  })

  it('a reason other than the doubt is shown in the card', () => {
    expect(actionsRowHtml(card(kase({ state: 'failed', reason: 'jira <down>' }, NN)), RUN)).toBe('<tr><th>Actions</th><td>ticket: failed (jira &lt;down&gt;)</td></tr>')
  })

  it('keeps the evidence path when nothing is needed (a hand PASS)', () => {
    expect(actionsRowHtml(card(kase(NN, NN, { evidence: 'hand/s/REPRO.md' })), RUN)).toBe('<tr><th>Actions</th><td>—<br>Evidence: <code>hand/s/REPRO.md</code></td></tr>')
  })

  it('a dash when nothing is needed', () => {
    expect(actionsRowHtml(card(kase(NN, NN)), RUN)).toBe('<tr><th>Actions</th><td>—</td></tr>')
  })
})
