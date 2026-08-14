import { describe, expect, it } from 'vitest'
import { buildJournalViewModel } from '../../lib/view/journal.mjs'
import { JIRA_BASE, PCHEN, TITLE, XUYIN, journalEvent, projection } from './fixtures.mjs'

const events = [
  journalEvent(),
  journalEvent({
    eventId: 'evt-2', issueKey: 'BCFR-1', eventType: 'recovery',
    recordedOperator: { accountId: PCHEN, displayName: 'pchen' },
    at: '2026-08-14T01:00:00.000Z', commandId: 'cmd-orig', recoveryCommandId: 'cmd-repair',
    receiptIds: ['rcpt-2'],
  }),
  journalEvent({
    eventId: 'evt-3', issueKey: 'BCDA-22', eventType: 'delivery',
    recordedOperator: null, at: '2026-08-13T10:00:00.000Z', commandId: null,
    deliveryIds: ['del-9'], receiptIds: ['rcpt-teams'],
  }),
]

const model = (filters = {}, extras = {}) => buildJournalViewModel({
  projection: projection([], {
    journal: events,
    jiraBaseUrl: JIRA_BASE,
    ...extras,
  }),
  filters,
})

describe('buildJournalViewModel', () => {
  it('titles the audit journal Customer Defect Triage', () => {
    const view = model()
    expect(view.title).toBe(TITLE)
    expect(view.view).toBe('Audit journal')
    expect(view.entries).toHaveLength(3)
  })

  it('filters by issue, event type, recorded operator, and time', () => {
    expect(model({ issue: 'BCDA-22' }).entries.map((row) => row.eventId)).toEqual(['evt-1', 'evt-3'])
    expect(model({ eventType: 'recovery' }).entries.map((row) => row.eventId)).toEqual(['evt-2'])
    expect(model({ operator: XUYIN }).entries.map((row) => row.eventId)).toEqual(['evt-1'])
    expect(model({
      timeFrom: '2026-08-13T09:00:00.000Z', timeTo: '2026-08-13T11:00:00.000Z',
    }).entries.map((row) => row.eventId)).toEqual(['evt-3'])
  })

  it('links commands, receipts, proposal, delivery, and recovery without secrets', () => {
    const assignment = model({ eventType: 'assignment' }).entries[0]
    expect(assignment.links).toEqual({
      issueUrl: `${JIRA_BASE}/browse/BCDA-22`,
      commandId: 'cmd-22',
      receiptIds: ['rcpt-1'],
      proposalDecisionId: 'prop-22',
      deliveryIds: ['del-1'],
      recoveryCommandId: null,
    })
    const recovery = model({ eventType: 'recovery' }).entries[0]
    expect(recovery.links.recoveryCommandId).toBe('cmd-repair')
    expect(recovery.recordedOperator).toEqual({ accountId: PCHEN, displayName: 'pchen' })
    expect(JSON.stringify(viewSafe(model()))).not.toMatch(/assigned by|performed by|Bearer |password|customer body/i)
  })

  it('strips raw customer bodies from a redaction fixture', () => {
    const view = model({}, {
      journal: [journalEvent({
        body: 'raw customer body',
        email: 'secret@example.test',
        commentBody: 'do not leak',
        token: 'jira-token',
      })],
    })
    const payload = JSON.stringify(view)
    expect(payload).not.toMatch(/raw customer body|secret@example|do not leak|jira-token/)
    expect(view.entries[0]).not.toHaveProperty('body')
    expect(view.entries[0]).not.toHaveProperty('email')
    expect(view.entries[0].recordedOperator.displayName).toBe('xuyin')
  })
})

const viewSafe = (view) => view
