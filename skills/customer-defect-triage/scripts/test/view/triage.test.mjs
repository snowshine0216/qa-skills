import { describe, expect, it } from 'vitest'
import { bodyFree } from '../../lib/owner/bodyFree.mjs'
import { buildTriageViewModel } from '../../lib/view/triage.mjs'
import {
  JIRA_BASE, NOW, PCHEN, SUMMARY_KEYS, TITLE, XUYIN, YAOLLI,
  acceptedRow, completeEmptyRow, escalatedRow, noProgressRow, nonTriageProcessed,
  pendingAssignRow, policyExceptionRow, processor, projection, recentAssignedRow,
  sourceRow, unresolvedRow,
} from './fixtures.mjs'

const liveRows = () => [escalatedRow(), acceptedRow(), sourceRow(), noProgressRow()]
const counts = (summaries) => Object.fromEntries(SUMMARY_KEYS.map((key) => [key, summaries[key].count]))
const model = (rows, filters = {}, extras = {}) => buildTriageViewModel({
  projection: projection(rows, extras), filters,
})

describe('buildTriageViewModel', () => {
  it('titles the live view Customer Defect Triage', () => {
    const view = model(liveRows())
    expect(view.title).toBe(TITLE)
    expect(view.view).toBe('Live triage')
    expect(view.freshness).toBe('2026-08-14T03:50:00.000Z')
  })

  it('exposes exactly four active summaries from the Stage 3 reducers', () => {
    const view = model([...liveRows(), nonTriageProcessed()])
    expect(Object.keys(view.summaries)).toEqual([...SUMMARY_KEYS])
    expect(counts(view.summaries)).toEqual({
      Escalated: 1,
      'Unscheduled · AI proposed': 1,
      'Unscheduled · Needs human review': 2,
      'No progress ≥14 days': 1,
    })
    expect(view.summaries.Escalated.issueKeys).toEqual(['BCFR-9'])
    expect(view.summaries['Unscheduled · AI proposed'].issueKeys).toEqual(['BCED-4'])
  })

  it('never places source-only processed rows in the four active summaries', () => {
    const view = model([nonTriageProcessed(), completeEmptyRow(), unresolvedRow()])
    expect(counts(view.summaries)).toEqual({
      Escalated: 0,
      'Unscheduled · AI proposed': 0,
      'Unscheduled · Needs human review': 0,
      'No progress ≥14 days': 0,
    })
  })

  it('reports a separate processing aggregate over complete source rows', () => {
    const view = model([
      ...liveRows(), nonTriageProcessed(), completeEmptyRow(), unresolvedRow(),
    ])
    expect(view.processingAggregate).toEqual({
      processed: 1,
      noProcessingObserved: 5,
      unresolved: 1,
      multiQe: 1,
    })
    expect(Object.keys(view.summaries)).not.toContain('Processed by QE')
  })

  it('defaults live rows to active plus retained recent and labels non-triage', () => {
    const view = model([
      ...liveRows(), nonTriageProcessed(), recentAssignedRow(), completeEmptyRow(),
    ])
    expect(view.rows.map((row) => row.issueKey)).toEqual([
      'BCFR-9', 'BCED-4', 'BCDA-1', 'BCDA-30', 'BCVE-2',
    ])
    expect(view.rows.find((row) => row.issueKey === 'BCDA-10700')).toBeUndefined()
    const filtered = model([nonTriageProcessed(), ...liveRows()], { processing: 'processed' })
    expect(filtered.rows).toHaveLength(1)
    expect(filtered.rows[0]).toMatchObject({
      issueKey: 'BCDA-10700',
      membershipLabel: 'Not active triage',
      category: 'Not active triage',
    })
    expect(counts(filtered.summaries).Escalated).toBe(1)
  })

  it('applies processing filters over complete source rows', () => {
    const rows = [...liveRows(), nonTriageProcessed(), completeEmptyRow(), unresolvedRow()]
    expect(model(rows, { processing: 'none' }).rows.map((row) => row.issueKey).toSorted()).toEqual([
      'BCDA-1', 'BCDA-3', 'BCED-4', 'BCFR-9', 'BCVE-2',
    ])
    expect(model(rows, { processing: 'unresolved' }).rows.map((row) => row.issueKey)).toEqual(['BCIN-8'])
    expect(model(rows, { processing: 'unresolved' }).rows[0].membershipLabel).toBe('Not active triage')
  })

  it('sorts priority descending then oldest meaningful progress then key', () => {
    const view = model([
      sourceRow({ issueKey: 'BCDA-9', priority: { name: 'High' }, lastMeaningfulProgressAt: '2026-08-02T00:00:00.000Z' }),
      sourceRow({ issueKey: 'BCDA-2', priority: { name: 'High' }, lastMeaningfulProgressAt: '2026-08-01T00:00:00.000Z' }),
      sourceRow({ issueKey: 'BCDA-1', priority: { name: 'Highest' }, lastMeaningfulProgressAt: '2026-08-03T00:00:00.000Z' }),
      sourceRow({ issueKey: 'BCDA-8', priority: { name: 'High' }, lastMeaningfulProgressAt: '2026-08-01T00:00:00.000Z' }),
    ])
    expect(view.rows.map((row) => row.issueKey)).toEqual(['BCDA-1', 'BCDA-2', 'BCDA-8', 'BCDA-9'])
  })

  it('projects required fields, Jira URLs, and no-comment fallback copy', () => {
    const view = model([sourceRow({
      latestComment: null,
      createdAt: '2026-07-01T08:00:00.000Z',
    })])
    expect(view.rows[0]).toMatchObject({
      issueKey: 'BCDA-1',
      jiraUrl: `${JIRA_BASE}/browse/BCDA-1`,
      company: 'Acme',
      summary: 'Sanitized customer outage',
      category: 'Unscheduled · Needs human review',
      priority: 'Medium',
      status: 'Open',
      processingEvidenceStatus: 'complete',
      latestComment: { copy: 'No comments yet', createdAt: '2026-07-01T08:00:00.000Z' },
    })
    expect(view.rows[0].lastUpdate.at).toBe('2026-08-10T12:00:00.000Z')
    expect(view.rows[0].proposal.copy).toMatch(/No proposal · 62% < 90% gate/)
  })

  it('keeps pending selectedAccountId distinct from reread-confirmed currentAssignee', () => {
    const row = model([pendingAssignRow()]).rows[0]
    expect(row.assignmentCommand.selectedAccountId).toBe(PCHEN)
    expect(row.currentAssignee.accountId).toBe(YAOLLI)
    expect(row.assignmentCommand.selectedAccountId).not.toBe(row.currentAssignee.accountId)
    expect(row.processedBy).toEqual([])
  })

  it('exposes deterministic body-free processedBy including non-triage source issues', () => {
    const dirty = processor(XUYIN, {
      body: 'customer comment must not survive',
      email: 'qe@example.test',
      displayName: 'should-not-appear',
    })
    const row = model([nonTriageProcessed(), sourceRow({
      issueKey: 'BCDA-55',
      inTriage: false,
      processedBy: [dirty, processor(PCHEN, { firstProcessedAt: '2026-08-05T04:00:00.000Z' })],
    })], { processing: 'processed' }).rows.find((item) => item.issueKey === 'BCDA-55')
    expect(row.processedBy.map((item) => item.accountId)).toEqual([PCHEN, XUYIN])
    expect(bodyFree(row.processedBy)).toBe(true)
    expect(row.processedBy[0].reasons).toEqual(['roster_comment'])
    expect(row.processedBy[0].evidenceRefs[0]).toEqual(expect.objectContaining({ commentId: expect.any(String) }))
    expect(JSON.stringify(row.processedBy)).not.toMatch(/customer comment|example\.test|should-not-appear/)
  })

  it('presents recent assignment overlay states in the same table', () => {
    const assigned = model([recentAssignedRow()]).rows[0]
    expect(assigned.recentState).toBe('Recently human assigned')
    expect(assigned.category).toBe('Recently human assigned')
    const reconciling = model([sourceRow({
      issueKey: 'BCDA-31',
      inTriage: false,
      command: {
        commandId: 'cmd-31', actionKind: 'assign', state: 'partial',
        remoteWrites: { assignee: true, serviceComment: false },
      },
    })]).rows[0]
    expect(reconciling.recentState).toBe('Assignment reconciliation')
  })

  it('AND-combines search and field filters without changing global counts', () => {
    const rows = [
      sourceRow({ issueKey: 'BCDA-1', company: 'Acme', status: { name: 'Open' } }),
      sourceRow({
        issueKey: 'BCFR-2', project: { key: 'BCFR' }, company: 'Beta',
        priority: { name: 'High' }, status: { name: 'In Progress' },
        latestComment: { excerpt: 'need logs', authorDisplayName: 'pchen', at: NOW },
      }),
    ]
    const view = model(rows, {
      q: 'beta logs', project: 'BCFR', priority: 'High', status: 'In Progress',
    })
    expect(view.rows.map((row) => row.issueKey)).toEqual(['BCFR-2'])
    expect(counts(view.summaries)['Unscheduled · Needs human review']).toBe(2)
    expect(model(rows, { q: 'no-such' }).rows).toEqual([])
  })

  it('disables ordinary assignment for non-triage and escalated-plus-unscheduled exception', () => {
    const hidden = model([nonTriageProcessed()], { processing: 'processed' }).rows[0]
    expect(hidden.assignmentPolicy).toMatchObject({
      allowed: false,
      code: 'not_active_triage',
    })
    expect(hidden.assignmentPolicy.reason).toMatch(/Not active triage/i)
    const exception = model([policyExceptionRow()]).rows[0]
    expect(exception.assignmentPolicy).toMatchObject({
      allowed: false,
      code: 'qe_poc_not_applicable_policy_exception',
    })
    expect(exception.assignmentPolicy.reason).toMatch(/policy exception/i)
    expect(model([escalatedRow()]).rows[0].assignmentPolicy.allowed).toBe(true)
    expect(model([sourceRow()]).rows[0].assignmentPolicy.allowed).toBe(true)
  })

  it('exposes prior completed command id and origin proposal ref for reassignment', () => {
    const row = model([recentAssignedRow()]).rows[0]
    expect(row.assignmentCommand.commandId).toBe('cmd-30')
    expect(row.assignmentCommand.originProposalDecisionRef).toBe('prop-30')
    expect(row.originProposalDecisionRef).toBe('prop-30')
    expect(row.sourceRevision).toBe('rev-30')
  })
})
