import { describe, expect, it } from 'vitest'
import { journalQuery } from '../../../static/api.js'
import { renderSummary } from '../../../static/render-summary.mjs'
import {
  assignBody, assignControls, mutationAnnouncement, parseView, successAnnouncement,
  toSearch,
} from '../../../static/state.mjs'

const operator = { accountId: 'op-1', displayName: 'Pat', operatorDirectoryVersion: 'dir-1' }
const roster = [{ accountId: 'qe-a', displayName: 'Ada' }, { accountId: 'qe-b', displayName: 'Bo' }]

const firstRow = {
  sourceRevision: 'rev-1',
  proposalDecisionFingerprint: 'fp-1',
  assignmentCommand: null,
  assignmentPolicy: { allowed: true, code: null, reason: null },
  proposal: { proposedQePOC: null },
  currentAssignee: null,
}

const completedRow = {
  sourceRevision: 'rev-40',
  proposalDecisionFingerprint: 'fp-old',
  originProposalDecisionRef: 'prop-40',
  assignmentCommand: {
    state: 'completed',
    commandId: 'cmd-40',
    actionKind: 'assign',
    selectedAccountId: 'qe-a',
    originProposalDecisionRef: 'prop-40',
  },
  assignmentPolicy: { allowed: true, code: null, reason: null },
  proposal: { proposedQePOC: { accountId: 'qe-a' } },
  currentAssignee: { accountId: 'qe-a' },
}

describe('page assignment and journal state', () => {
  it('does not announce success or reload on non-success assign or repair', () => {
    for (const kind of ['assign', 'repair']) {
      for (const status of [400, 403, 500]) {
        const result = mutationAnnouncement(status, 'BCDA-1', kind)
        expect(result.reload).toBe(false)
        expect(result.tone).toBe('error')
        expect(result.message).toMatch(/error/i)
        expect(result.message).not.toMatch(/assigned|submitted/i)
      }
      const reconciling = mutationAnnouncement(202, 'BCDA-1', kind)
      expect(reconciling).toMatchObject({ reload: false, tone: 'reconciling' })
      expect(reconciling.message).toMatch(/reconciling/i)
      const stale = mutationAnnouncement(409, 'BCDA-1', kind)
      expect(stale).toMatchObject({ reload: false, tone: 'stale' })
      expect(stale.message).toMatch(/stale/i)
    }
  })

  it('announces success only after reread-confirmed currentAssignee', () => {
    expect(successAnnouncement({ currentAssignee: { accountId: 'qe-a' } }, 'qe-a', 'BCDA-40'))
      .toBe('Assigned BCDA-40')
    expect(successAnnouncement({ currentAssignee: { accountId: 'qe-b' } }, 'qe-a', 'BCDA-40'))
      .toMatch(/reconciling/i)
    expect(successAnnouncement(null, 'qe-a', 'BCDA-40')).toMatch(/reconciling/i)
    expect(mutationAnnouncement(200, 'BCDA-40').reload).toBe(true)
    expect(mutationAnnouncement(200, 'BCDA-40').tone).not.toBe('success')
  })

  it('disables Assign & comment until recorded operator and selected eligible QE exist', () => {
    expect(assignControls({
      row: firstRow, operator, draft: {}, roster,
    }).disabled).toBe(true)
    expect(assignControls({
      row: firstRow, operator: null, draft: { selectedAccountId: 'qe-a' }, roster,
    }).disabled).toBe(true)
    expect(assignControls({
      row: firstRow, operator, draft: { selectedAccountId: 'not-rostered' }, roster,
    }).disabled).toBe(true)
    expect(assignControls({
      row: firstRow, operator, draft: { selectedAccountId: 'qe-a' }, roster,
    }).disabled).toBe(false)
    expect(assignControls({
      row: completedRow, operator, draft: {}, roster,
    })).toMatchObject({ disabled: true, selectDisabled: false, label: 'Assigned' })
    expect(assignControls({
      row: completedRow, operator, draft: { selectedAccountId: 'qe-b', overrideReason: 'domain_mismatch' }, roster,
    })).toMatchObject({ disabled: false, selectDisabled: false, label: 'Reassign & comment' })
  })

  it('posts assign for first assignment and reassign with prior command plus origin proposal', () => {
    const first = assignBody(firstRow, {
      selectedAccountId: 'qe-a', operator, commandId: 'cmd-new',
    })
    expect(first).toMatchObject({
      actionKind: 'assign',
      selectedAccountId: 'qe-a',
      expectedSourceRevision: 'rev-1',
      proposalDecisionFingerprint: 'fp-1',
    })
    expect(first.priorCommandId).toBeUndefined()
    expect(first.originProposalDecisionRef).toBeUndefined()

    const reassign = assignBody(completedRow, {
      selectedAccountId: 'qe-b', operator, commandId: 'cmd-re', overrideReason: 'domain_mismatch',
    })
    expect(reassign).toMatchObject({
      actionKind: 'reassign',
      priorCommandId: 'cmd-40',
      originProposalDecisionRef: 'prop-40',
      expectedSourceRevision: 'rev-40',
      overrideReason: 'domain_mismatch',
    })
    expect(reassign.proposalDecisionFingerprint).toBeUndefined()
  })

  it('keeps journal bookmark keys and sends them on loadJournal', () => {
    const parsed = parseView(
      '?view=journal&issue=BCDA-1&eventType=assignment&operator=qe-1&timeFrom=2026-08-01T00:00&timeTo=2026-08-14T18:00',
    )
    expect(parsed).toMatchObject({
      view: 'journal',
      issue: 'BCDA-1',
      eventType: 'assignment',
      operator: 'qe-1',
      timeFrom: '2026-08-01T00:00',
      timeTo: '2026-08-14T18:00',
    })
    const search = toSearch(parsed)
    expect(search).toContain('view=journal')
    expect(search).toContain('issue=BCDA-1')
    expect(search).toContain('eventType=assignment')
    expect(search).toContain('operator=qe-1')
    expect(search).toContain('timeFrom=')
    expect(search).toContain('timeTo=')
    expect(journalQuery(parsed)).toBe(
      '?issue=BCDA-1&eventType=assignment&operator=qe-1&timeFrom=2026-08-01T00%3A00&timeTo=2026-08-14T18%3A00',
    )
  })

  it('does not render the token null for zero-denominator correctness', () => {
    const html = renderSummary({
      cards: { proposalCorrectness: { numerator: 0, denominator: 0, value: null } },
    })
    expect(html).not.toMatch(/>null</)
    expect(html).toMatch(/Pending|—/)
  })
})
