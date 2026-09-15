import { describe, expect, it } from 'vitest'
import { comparisonCopy } from '../../../static/state.mjs'
import { bodyFree } from '../../lib/owner/bodyFree.mjs'
import { LIVE_SOURCE_PROJECTS } from '../../lib/source-scope.mjs'
import { PROCESSING_UNSEEN } from '../../lib/view/constants.mjs'
import { parseTriageQuery } from '../../lib/view/query.mjs'
import { buildTriageViewModel } from '../../lib/view/triage.mjs'
import {
  JIRA_BASE, NOW, PCHEN, SUMMARY_KEYS, TITLE, XUYIN, YAOLLI,
  acceptedRow, botOnlyRow, completeEmptyRow, eligibleNoProgressComment,
  escalatedRow, humanLookedRow, noProgressRow, nonTriageProcessed,
  pendingAssignRow, policyExceptionRow, processor, projection,
  recentAssignedRow, sourceRow, unresolvedRow,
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

  it('defaults to every fetched row and can filter back to active triage', () => {
    const view = model([
      ...liveRows(), nonTriageProcessed(), recentAssignedRow(), completeEmptyRow(),
    ])
    expect(view.rows.map((row) => row.issueKey)).toEqual(expect.arrayContaining([
      'BCFR-9', 'BCED-4', 'BCDA-1', 'BCDA-30', 'BCVE-2', 'BCDA-10700',
    ]))
    expect(view.rows.find((row) => row.issueKey === 'BCDA-10700')).toMatchObject({
      membershipLabel: 'Not active triage',
    })
    const liveOnly = model([
      ...liveRows(), nonTriageProcessed(), recentAssignedRow(), completeEmptyRow(),
    ], { processing: 'live' })
    expect(liveOnly.rows.map((row) => row.issueKey)).toEqual([
      'BCED-4', 'BCDA-1', 'BCDA-30', 'BCVE-2', 'BCFR-9',
    ])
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

  it('sorts newest Jira update first then priority then key', () => {
    const view = model([
      sourceRow({ issueKey: 'BCDA-9', priority: { name: 'High' }, updatedAt: '2026-08-10T00:00:00.000Z' }),
      sourceRow({ issueKey: 'BCDA-2', priority: { name: 'High' }, updatedAt: '2026-08-12T00:00:00.000Z' }),
      sourceRow({ issueKey: 'BCDA-1', priority: { name: 'Highest' }, updatedAt: '2026-08-11T00:00:00.000Z' }),
      sourceRow({ issueKey: 'BCDA-8', priority: { name: 'High' }, updatedAt: '2026-08-12T00:00:00.000Z' }),
    ])
    expect(view.rows.map((row) => row.issueKey)).toEqual(['BCDA-2', 'BCDA-8', 'BCDA-1', 'BCDA-9'])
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
    expect(view.rows[0].proposal.copy).toMatch(/No proposal · 62% < 80% gate/)
    const named = model([sourceRow({
      issueKey: 'BCDA-62',
      proposedQePOC: { accountId: XUYIN, displayName: 'xuyin' },
      proposalConfidence: 0.62,
      abstentionReason: 'below_threshold',
    })]).rows[0]
    expect(named.proposal.copy).toBe('No proposal · xuyin · 62% < 80% gate')
    const accepted = model([sourceRow({
      issueKey: 'BCSA-5409',
      disposition: 'accepted',
      proposedQePOC: { accountId: YAOLLI, displayName: 'nwang' },
      proposalConfidence: 0.82,
      abstentionReason: null,
    })]).rows[0]
    expect(accepted.proposal.copy).toBe('nwang · 82%')
    const belowSixty = model([sourceRow({
      issueKey: 'BCDA-64',
      proposedQePOC: { accountId: XUYIN, displayName: 'lizhu' },
      proposalConfidence: 0.4,
      abstentionReason: 'unmapped_css',
    })]).rows[0]
    expect(belowSixty.proposal.copy).toBe('No proposal · lizhu · 40% · unmapped_css')
    const unmappedLow = model([sourceRow({
      issueKey: 'BCDA-65',
      proposedQePOC: { accountId: XUYIN, displayName: 'lizhu' },
      proposalConfidence: 0.2,
      abstentionReason: 'below_60_unmapped',
    })]).rows[0]
    expect(unmappedLow.proposal.copy).toBe('No proposal · lizhu · 20% · below_60_unmapped')
    const cssOnly = model([sourceRow({
      issueKey: 'BCDA-66',
      proposedQePOC: { accountId: XUYIN, displayName: 'lizhu' },
      proposalConfidence: 0.4,
      abstentionReason: 'css_only',
      proposalWhy: {
        case: 'css_only',
        sentence: 'Current assignee is Xiaoning (mapped to: yaolli), but no matching domain; fallback lizhu.',
        cssDisplayName: 'Xiaoning',
        cssQe: 'yaolli',
        domainLabel: null,
        domainQe: null,
      },
    })]).rows[0]
    expect(cssOnly.proposal.copy).toBe('No proposal · lizhu · 40% · css_only')
    expect(cssOnly.proposal.why)
      .toBe('Current assignee is Xiaoning (mapped to: yaolli), but no matching domain; fallback lizhu.')
    expect(cssOnly.proposal.proposedQePOC).toEqual({ accountId: XUYIN, displayName: 'lizhu' })
    expect(model([sourceRow({
      issueKey: 'BCDA-67',
      proposedQePOC: { accountId: XUYIN, displayName: 'lizhu' },
      proposalConfidence: 0.4,
      abstentionReason: 'domain_only',
    })]).rows[0].proposal.copy).toBe('No proposal · lizhu · 40% · domain_only')
    expect(model([sourceRow({
      issueKey: 'BCDA-68',
      proposedQePOC: { accountId: XUYIN, displayName: 'lizhu' },
      proposalConfidence: 0.4,
      abstentionReason: 'css_domain_conflict',
    })]).rows[0].proposal.copy).toBe('No proposal · lizhu · 40% · css_domain_conflict')
  })

  it('labels policy-exception and missing-evidence proposals without inventing a QE', () => {
    const exception = model([sourceRow({
      issueKey: 'BCDA-10877',
      escalated: true,
      unscheduled: true,
      disposition: 'qe_poc_not_applicable_policy_exception',
      proposalConfidence: null,
      abstentionReason: null,
    })]).rows[0]
    expect(exception.proposal.copy).toBe('Policy exception — no QE proposal')
    expect(exception.proposal.why).toBeUndefined()
    expect(exception.proposal.proposedQePOC).toBeNull()
    const scheduledEscalated = model([sourceRow({
      issueKey: 'BCFR-5847',
      escalated: true,
      unscheduled: false,
      disposition: 'human_review_required',
      proposalConfidence: null,
      abstentionReason: 'missing_evidence',
    })]).rows[0]
    expect(scheduledEscalated.proposal.copy).toBe('Policy exception — no QE proposal')
    const review = model([sourceRow({
      issueKey: 'BCDA-10890',
      escalated: false,
      unscheduled: true,
      disposition: 'human_review_required',
      proposalConfidence: null,
      abstentionReason: 'missing_evidence',
    })]).rows[0]
    expect(review.proposal.copy).toBe('Needs human review · no live ranking')
    expect(review.proposal.why).toBeUndefined()
    expect(review.proposal.proposedQePOC).toBeNull()
    const processed = model([sourceRow({
      issueKey: 'BCDA-10857',
      processedBy: [processor(XUYIN)],
      disposition: 'human_review_required',
      proposalConfidence: null,
      abstentionReason: 'missing_evidence',
    })]).rows[0]
    expect(processed.proposal.copy).toBe('QE processing known — not proposal eligible')
    expect(processed.proposal.why).toBeUndefined()
    expect(processed.proposal.proposedQePOC).toBeNull()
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
    const named = model([sourceRow({
      issueKey: 'BCDA-57',
      processedBy: [processor(XUYIN)],
      identityNames: { [XUYIN]: 'xuyin' },
    })]).rows[0]
    expect(named.identityNames[XUYIN]).toBe('xuyin')
    expect(named.processingLabel).toBe('QE processing known')
    expect(named.processingEvidenceStatus).toBe('complete')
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
        latestComment: { excerpt: 'need logs', authorDisplayName: 'Jira Integration', at: NOW },
      }),
    ]
    const view = model(rows, {
      q: 'beta logs', project: 'BCFR', priority: 'High', status: 'In Progress',
    })
    expect(view.rows.map((row) => row.issueKey)).toEqual(['BCFR-2'])
    expect(counts(view.summaries)['Unscheduled · Needs human review']).toBe(2)
    expect(model(rows, { q: 'no-such' }).rows).toEqual([])
  })

  it('filters hour-projection project objects by key, not display name', () => {
    const rows = [
      sourceRow({
        issueKey: 'BCSA-5409',
        project: { key: 'BCSA', name: 'BI-SecAuth CTC' },
      }),
      sourceRow({
        issueKey: 'BCFR-2',
        project: { key: 'BCFR', name: 'BI-Framework CTC' },
      }),
    ]
    const view = model(rows, { project: 'BCSA' })
    expect(view.rows.map((row) => row.issueKey)).toEqual(['BCSA-5409'])
    expect(model(rows, { project: 'BI-SecAuth CTC' }).rows).toEqual([])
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
    expect(exception.assignmentPolicy.reason).toBe('Escalated — no human or AI assign')
    expect(model([escalatedRow()]).rows[0].assignmentPolicy).toMatchObject({
      allowed: false,
      code: 'qe_poc_not_applicable_policy_exception',
      reason: 'Escalated — no human or AI assign',
    })
    expect(model([sourceRow()]).rows[0].assignmentPolicy.allowed).toBe(true)
    const processed = model([sourceRow({
      issueKey: 'BCDA-10857',
      processedBy: [processor(XUYIN)],
    })]).rows[0]
    expect(processed.assignmentPolicy).toMatchObject({
      allowed: false,
      code: 'rostered_qe_already_processed',
      reason: 'Rostered QE already processed — not proposal eligible',
    })
    const moved = model([{
      ...sourceRow({ issueKey: 'AHSC-3452', inTriage: false }),
      originIssueKey: 'BCED-6813',
      currentIssueKey: 'AHSC-3452',
      movedOutOfScope: true,
    }]).rows[0]
    expect(moved.assignmentPolicy).toMatchObject({ allowed: false, code: 'moved_out_of_scope' })
    expect(moved.assignmentPolicy.reason).toBe('Moved out of the source projects — assignment is unavailable')
    expect(moved.category).toBe('Moved out of source projects')
    expect(moved.originIssueKey).toBe('BCED-6813')
  })

  it('disallows assignment for candidate-only rows even when ingest left them in triage', () => {
    const candidate = model([sourceRow({
      issueKey: 'BCIN-9373',
      operationalMember: false,
      inTriage: true,
      unscheduled: true,
    })]).rows[0]
    expect(candidate.assignmentPolicy).toMatchObject({
      allowed: false,
      code: 'not_operational_member',
    })
    expect(candidate.assignmentPolicy.reason).toMatch(/presentation-only candidates/i)
    expect(model([sourceRow()]).rows[0].assignmentPolicy.allowed).toBe(true)
  })

  it('exposes sourceProjects from the projection or the live seven', () => {
    const omitted = model(liveRows())
    expect(omitted.sourceProjects).toEqual([...LIVE_SOURCE_PROJECTS])
    expect(omitted.sourceProjects).toContain('BCSA')
    expect(omitted.sourceProjects).toContain('QAC')
    expect(omitted.sourceProjects).toHaveLength(7)
    expect(model(liveRows(), {}, { sourceProjects: [] }).sourceProjects)
      .toEqual([...LIVE_SOURCE_PROJECTS])
    const stamped = model(liveRows(), {}, {
      sourceProjects: ['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN', 'BCSA', 'QAC'],
    })
    expect(stamped.sourceProjects).toEqual(['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN', 'BCSA', 'QAC'])
    expect(stamped.sourceProjects).toContain('QAC')
    expect(Object.isFrozen(stamped.sourceProjects)).toBe(true)
  })

  it('exposes prior completed command id and origin proposal ref for reassignment', () => {
    const row = model([recentAssignedRow()]).rows[0]
    expect(row.assignmentCommand.commandId).toBe('cmd-30')
    expect(row.assignmentCommand.originProposalDecisionRef).toBe('prop-30')
    expect(row.originProposalDecisionRef).toBe('prop-30')
    expect(row.sourceRevision).toBe('rev-30')
  })

  it('exposes unfiltered totalCount without stuffing All tickets into the four summaries', () => {
    const rows = [...liveRows(), nonTriageProcessed()]
    const view = model(rows)
    expect(view.totalCount).toBe(rows.length)
    expect(Object.keys(view.summaries)).toEqual([...SUMMARY_KEYS])
    expect(Object.keys(view.summaries)).not.toContain('All tickets')
    const filtered = model(rows, { processing: 'processed' })
    expect(filtered.totalCount).toBe(rows.length)
    expect(filtered.rows).toHaveLength(1)
  })

  it('exposes attentionCount without stuffing it into the four summaries', () => {
    const view = model([botOnlyRow(), humanLookedRow(), escalatedRow()])
    expect(view.attentionCount).toBe(1)
    expect(Object.keys(view.summaries)).toEqual([...SUMMARY_KEYS])
    expect(Object.keys(view.summaries)).not.toContain('All tickets')
    expect(Object.keys(view.summaries)).not.toContain('Needs AI or human schedule')
    expect(view.metricStrip.map((card) => card.label)).toEqual([
      'All tickets',
      'Escalated',
      'Needs AI or human schedule',
      'AI proposed',
      'Needs Human review',
      'No progress ≥14 days',
    ])
    expect(view.metricStrip.map((card) => card.key)).toEqual([
      'All tickets',
      'Escalated',
      'Needs AI or human schedule',
      'Unscheduled · AI proposed',
      'Unscheduled · Needs human review',
      'No progress ≥14 days',
    ])
    expect(view.metricStrip.find((card) => card.key === 'Needs AI or human schedule').count).toBe(1)
  })

  it('does not change attentionCount when processing filters shrink visible rows', () => {
    const rows = [botOnlyRow(), humanLookedRow(), escalatedRow()]
    const view = model(rows)
    const filtered = model(rows, { processing: 'processed' })
    expect(view.attentionCount).toBe(1)
    expect(filtered.attentionCount).toBe(view.attentionCount)
    expect(filtered.totalCount).toBe(view.totalCount)
    expect(filtered.rows.length).toBeLessThan(view.rows.length)
  })

  it('projects ADF overlay fields as trimmed plain text', () => {
    const row = model([sourceRow({
      affectedCustomers: {
        type: 'doc',
        content: [{
          type: 'paragraph',
          content: [{ type: 'text', text: '{Emirates - CS1055286}' }],
        }],
      },
      latestStatus: {
        type: 'doc',
        content: [{
          type: 'paragraph',
          content: [{ type: 'text', text: '  C5 - Dev Evaluation  ' }],
        }],
      },
    })]).rows[0]
    expect(row.affectedCustomers).toBe('{Emirates - CS1055286}')
    expect(row.latestStatus).toBe('C5 - Dev Evaluation')
  })

  it('separates needs-attention rows, sorts them first, and allows Assign when unseen', () => {
    const view = model([
      humanLookedRow({ updatedAt: '2026-08-14T00:00:00.000Z' }),
      botOnlyRow({ updatedAt: '2026-08-10T00:00:00.000Z' }),
    ])
    expect(view.rows.map((row) => row.issueKey)).toEqual(['BCFR-5960', 'BCVE-9909'])
    expect(view.attentionRows.map((row) => row.issueKey)).toEqual(['BCFR-5960'])
    expect(view.otherRows.map((row) => row.issueKey)).toEqual(['BCVE-9909'])
    expect(view.rows[0]).toMatchObject({
      needsAttention: true,
      membershipLabel: 'Not active triage',
      assignmentPolicy: { allowed: true },
    })
    expect(view.rows[1]).toMatchObject({
      needsAttention: false,
      membershipLabel: 'Not active triage',
      assignmentPolicy: { allowed: false, code: 'not_active_triage' },
    })
  })

  it('keeps only needsAttention rows for processing=unseen', () => {
    const rows = [botOnlyRow(), humanLookedRow(), escalatedRow(), nonTriageProcessed()]
    const unseen = model(rows, { processing: PROCESSING_UNSEEN })
    expect(unseen.rows.map((row) => row.issueKey)).toEqual(['BCFR-5960'])
    expect(unseen.rows[0].needsAttention).toBe(true)
    expect(parseTriageQuery(new URLSearchParams('processing=unseen')).processing)
      .toBe(PROCESSING_UNSEEN)
  })

  it('keeps scheduled stale tickets off live triage and on the no-progress view', () => {
    const scheduledStale = sourceRow({
      issueKey: 'BCIN-9182',
      project: { key: 'BCIN' },
      inTriage: false,
      unscheduled: false,
      stale14d: true,
      noProgress14Days: true,
    })
    const live = model([sourceRow(), scheduledStale])
    expect(live.rows.map((row) => row.issueKey)).toEqual(['BCDA-1'])
    expect(live.totalCount).toBe(1)
    expect(live.rows.some((row) => row.issueKey === 'BCIN-9182')).toBe(false)
  })

  it('scopes no-progress view to tagged stale rows and keeps chrome when none are tagged', () => {
    const scheduledStale = sourceRow({
      issueKey: 'BCIN-9182',
      project: { key: 'BCIN' },
      inTriage: false,
      unscheduled: false,
      noProgress14Days: true,
      noProgressComment: eligibleNoProgressComment(),
    })
    const aliasStale = sourceRow({
      issueKey: 'BCVE-9312',
      project: { key: 'BCVE' },
      inTriage: false,
      unscheduled: false,
      stale14d: true,
      noProgressComment: eligibleNoProgressComment(),
    })
    const view = model([
      noProgressRow(), sourceRow(), scheduledStale, aliasStale,
    ], { view: 'no-progress' })
    expect(view.view).toBe('No progress ≥14 days')
    expect(view.totalCount).toBe(3)
    expect(view.rows.map((row) => row.issueKey).toSorted()).toEqual([
      'BCIN-9182', 'BCVE-2', 'BCVE-9312',
    ])
    expect(parseTriageQuery(new URLSearchParams('view=no-progress')).view).toBe('no-progress')
    const empty = model([sourceRow()], { view: 'no-progress' })
    expect(empty.view).toBe('No progress ≥14 days')
    expect(empty.totalCount).toBe(0)
    expect(empty.rows).toEqual([])
    expect(empty.attentionRows).toEqual([])
    expect(empty.otherRows).toEqual([])
  })

  it('parses qe from triage query params', () => {
    expect(parseTriageQuery(new URLSearchParams(`qe=${YAOLLI}`)).qe).toBe(YAOLLI)
  })

  it('keeps comment-only QE matches and drops non-matches when qe is set', () => {
    const commentOnly = sourceRow({
      issueKey: 'BCDA-70',
      proposedQePOC: null,
      currentAssignee: null,
      processedBy: [processor(YAOLLI)],
    })
    const other = sourceRow({
      issueKey: 'BCDA-71',
      proposedQePOC: { accountId: XUYIN, displayName: 'xuyin' },
      currentAssignee: { accountId: XUYIN, displayName: 'xuyin' },
      processedBy: [processor(XUYIN)],
    })
    expect(model([commentOnly, other], { qe: YAOLLI }).rows.map((row) => row.issueKey))
      .toEqual(['BCDA-70'])
  })

  it('matches source proposedQePOC even when disposition is human_review_required', () => {
    const view = model([sourceRow({
      issueKey: 'BCDA-72',
      disposition: 'human_review_required',
      proposedQePOC: { accountId: YAOLLI, displayName: 'yaolli' },
    })], { qe: YAOLLI })
    expect(view.rows.map((row) => row.issueKey)).toEqual(['BCDA-72'])
    expect(view.rows[0].proposal.proposedQePOC).toEqual({
      accountId: YAOLLI,
      displayName: 'yaolli',
    })
  })

  it('after completed assign with a suggested QE does not say no AI proposal', () => {
    const view = model([sourceRow({
      issueKey: 'BCDA-94',
      disposition: 'human_review_required',
      proposedQePOC: { accountId: YAOLLI, displayName: 'yaolli' },
      proposalConfidence: 0.4,
      abstentionReason: 'css_only',
      assignmentCommand: {
        commandId: 'cmd-94',
        selectedAccountId: YAOLLI,
        state: 'completed',
        actionKind: 'assign',
      },
    })])
    expect(view.rows[0].proposal.proposedQePOC).toEqual({
      accountId: YAOLLI,
      displayName: 'yaolli',
    })
    expect(comparisonCopy(view.rows[0])).not.toBe('Human selected · No AI proposal')
    expect(comparisonCopy(view.rows[0])).toBe('AI proposed · Human assigned')
  })

  it('does not treat a CSS-named current assignee as the selected QE', () => {
    const view = model([sourceRow({
      issueKey: 'BCDA-73',
      currentAssignee: { accountId: 'person-xiaoning', displayName: 'Xiaoning Cui' },
    })], { qe: YAOLLI })
    expect(view.rows).toEqual([])
  })

  it('sorts QE matches proposed then current-assignee then comment-only', () => {
    const commentOnly = sourceRow({
      issueKey: 'BCDA-80',
      updatedAt: '2026-08-14T00:00:00.000Z',
      processedBy: [processor(YAOLLI)],
    })
    const assigned = sourceRow({
      issueKey: 'BCDA-81',
      updatedAt: '2026-08-13T00:00:00.000Z',
      currentAssignee: { accountId: YAOLLI, displayName: 'yaolli' },
    })
    const proposed = sourceRow({
      issueKey: 'BCDA-82',
      updatedAt: '2026-08-12T00:00:00.000Z',
      proposedQePOC: { accountId: YAOLLI, displayName: 'yaolli' },
    })
    expect(model([commentOnly, assigned, proposed], { qe: YAOLLI }).rows.map((row) => row.issueKey))
      .toEqual(['BCDA-82', 'BCDA-81', 'BCDA-80'])
  })

  it('does not split attention sections when qe is set', () => {
    const commentAttention = botOnlyRow({
      issueKey: 'BCFR-7000',
      updatedAt: '2026-08-14T00:00:00.000Z',
      needsAttention: true,
      processedBy: [processor(YAOLLI)],
    })
    const proposed = sourceRow({
      issueKey: 'BCDA-83',
      updatedAt: '2026-08-10T00:00:00.000Z',
      proposedQePOC: { accountId: YAOLLI, displayName: 'yaolli' },
    })
    const view = model([commentAttention, proposed], { qe: YAOLLI })
    expect(view.attentionRows).toEqual([])
    expect(view.otherRows).toEqual([])
    expect(view.rows.map((row) => row.issueKey)).toEqual(['BCDA-83', 'BCFR-7000'])
  })

  it('keeps unscheduled human-looked HRR off Needs review and Assign', () => {
    const row = humanLookedRow({ inTriage: true, unscheduled: true })
    const view = model([row])
    expect(view.rows[0].category).toBe('Not active triage')
    expect(view.rows[0].assignmentPolicy.allowed).toBe(false)
    expect(view.rows[0].assignmentPolicy.code).toBe('human_already_processed')
    expect(view.rows[0].assignmentPolicy.reason).toMatch(/human already processed|assign not needed/i)
    expect(view.summaries['Unscheduled · Needs human review'].issueKeys).not.toContain(row.issueKey)
  })

  it('keeps unscheduled bot-only HRR on Needs review with Assign on', () => {
    const row = botOnlyRow({ inTriage: true, unscheduled: true, escalated: false })
    const view = model([row])
    expect(view.rows[0].category).toBe('Unscheduled · Needs human review')
    expect(view.rows[0].assignmentPolicy.allowed).toBe(true)
    expect(view.summaries['Unscheduled · Needs human review'].issueKeys).toContain(row.issueKey)
  })

  it('keeps unlabeled Urgent Research on Live Attention and drops listed Q3 from the unscheduled overlay', () => {
    const unlabeledUr = sourceRow({
      issueKey: 'BCVE-9836',
      project: { key: 'BCVE' },
      unscheduled: true,
      inTriage: true,
      labels: [],
    })
    const q3 = sourceRow({
      issueKey: 'BCDA-10854',
      project: { key: 'BCDA' },
      unscheduled: true,
      inTriage: true,
      labels: ['yaoli_Q3'],
    })
    const escalatedQ3 = sourceRow({
      issueKey: 'BCFR-9001',
      project: { key: 'BCFR' },
      escalated: true,
      unscheduled: true,
      inTriage: true,
      labels: ['yaoli_Q3'],
      disposition: 'qe_poc_not_applicable_policy_exception',
    })
    const view = model([unlabeledUr, q3, escalatedQ3])
    expect(view.rows.map((row) => row.issueKey)).toEqual(expect.arrayContaining([
      'BCVE-9836', 'BCDA-10854', 'BCFR-9001',
    ]))
    expect(view.attentionRows.map((row) => row.issueKey)).toContain('BCVE-9836')
    expect(view.attentionRows.map((row) => row.issueKey)).not.toContain('BCDA-10854')
    expect(view.summaries['Unscheduled · Needs human review'].issueKeys).toContain('BCVE-9836')
    expect(view.summaries['Unscheduled · Needs human review'].issueKeys).not.toContain('BCDA-10854')
    expect(view.summaries['Unscheduled · AI proposed'].issueKeys).not.toContain('BCDA-10854')
    expect(view.rows.find((row) => row.issueKey === 'BCDA-10854').category).toBe('Not active triage')
    expect(view.summaries.Escalated.issueKeys).toContain('BCFR-9001')
    expect(view.attentionRows.map((row) => row.issueKey)).not.toContain('BCFR-9001')
  })

  it('keeps 26.12 scheduled-stale on no-progress and off live triage', () => {
    const scheduledStale = sourceRow({
      issueKey: 'BCIN-2612',
      project: { key: 'BCIN' },
      inTriage: false,
      unscheduled: false,
      noProgress14Days: true,
      stale14d: true,
      noProgressComment: eligibleNoProgressComment(),
      labels: ['yaoli_Q3'],
    })
    const live = model([sourceRow(), scheduledStale])
    expect(live.rows.map((row) => row.issueKey)).toEqual(['BCDA-1'])
    const stale = model([sourceRow(), scheduledStale], { view: 'no-progress' })
    expect(stale.rows.map((row) => row.issueKey)).toContain('BCIN-2612')
  })

  it('keeps accepted both-hit AI proposed when a human also commented', () => {
    const row = {
      ...acceptedRow(),
      comments: humanLookedRow().comments,
      latestComment: humanLookedRow().latestComment,
    }
    const view = model([row])
    expect(view.rows[0].category).toBe('Unscheduled · AI proposed')
    expect(view.summaries['Unscheduled · AI proposed'].count).toBe(1)
    expect(view.summaries['Unscheduled · AI proposed'].issueKeys).toContain(row.issueKey)
  })

  it('does not admit a broad-only row when liveViewMember is false', () => {
    const live = model([
      sourceRow(),
      sourceRow({
        issueKey: 'BCVE-9400',
        liveViewMember: false,
        operationalMember: false,
        unscheduled: true,
        noProgress14Days: false,
        stale14d: false,
      }),
    ])
    expect(live.rows.map((row) => row.issueKey)).toEqual(['BCDA-1'])
  })

  it('keeps old projections without liveViewMember on the existing stale-only fallback', () => {
    const scheduledStale = sourceRow({
      issueKey: 'BCIN-9182',
      inTriage: false,
      unscheduled: false,
      stale14d: true,
      noProgress14Days: true,
    })
    const live = model([sourceRow(), scheduledStale])
    expect(live.rows.map((row) => row.issueKey)).toEqual(['BCDA-1'])
  })

  it('does not admit legacy stale flags alone into the no-progress tab or metric', () => {
    const flagged = sourceRow({
      issueKey: 'BCIN-9182',
      inTriage: false,
      unscheduled: false,
      noProgress14Days: true,
      stale14d: true,
    })
    const view = model([sourceRow(), flagged], { view: 'no-progress' })
    expect(view.rows).toEqual([])
    expect(view.summaries['No progress ≥14 days'].count).toBe(0)
    expect(view.summaries['No progress ≥14 days'].issueKeys).toEqual([])
    const live = model([sourceRow(), flagged])
    expect(live.rows.map((row) => row.issueKey)).toEqual(['BCDA-1'])
  })

  it('excludes malformed and unknown noProgressComment DTOs from the tab and metric', () => {
    const rows = [
      sourceRow({
        issueKey: 'BCDA-OLD',
        noProgress14Days: true,
        noProgressComment: { schemaVersion: 'no-progress-comment/v0', state: 'eligible' },
      }),
      sourceRow({
        issueKey: 'BCDA-MISS',
        stale14d: true,
        noProgressComment: { state: 'eligible' },
      }),
      sourceRow({
        issueKey: 'BCDA-UNK',
        noProgress14Days: true,
        noProgressComment: eligibleNoProgressComment({
          state: 'unknown',
          reason: 'incomplete-evidence',
          basis: null,
          basisAt: null,
          ageDays: null,
        }),
      }),
    ]
    const view = model(rows, { view: 'no-progress' })
    expect(view.rows).toEqual([])
    expect(view.summaries['No progress ≥14 days'].count).toBe(0)
  })

  it('selects the four live-probe keys that have old comments and false legacy flags', () => {
    const asOf = '2026-09-15T01:00:06.602Z'
    const lastCommentAt = '2026-09-01T01:00:06.602Z'
    const probe = (issueKey) => sourceRow({
      issueKey,
      project: { key: issueKey.split('-')[0] },
      status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
      noProgress14Days: false,
      stale14d: false,
      unscheduled: false,
      inTriage: false,
      noProgressComment: eligibleNoProgressComment({
        lastCommentAt,
        basisAt: lastCommentAt,
        ageDays: 14,
        asOf,
      }),
    })
    const keys = ['BCVE-10124', 'BCIN-9373', 'BCIN-9539', 'BCDA-10197']
    const view = model(keys.map(probe), { view: 'no-progress' }, {
      health: { status: 'ok', freshness: asOf, revision: 'rev-1' },
    })
    expect(view.rows.map((row) => row.issueKey).toSorted()).toEqual([...keys].toSorted())
    expect(view.summaries['No progress ≥14 days'].count).toBe(keys.length)
    expect(view.summaries['No progress ≥14 days'].issueKeys.toSorted()).toEqual([...keys].toSorted())
  })

  it('keeps the no-progress metric on the unfiltered fetched universe', () => {
    const rows = [
      sourceRow({
        issueKey: 'BCVE-10124',
        company: 'Acme',
        noProgress14Days: false,
        stale14d: false,
        noProgressComment: eligibleNoProgressComment(),
      }),
      sourceRow({
        issueKey: 'BCIN-9373',
        company: 'Beta',
        noProgress14Days: false,
        stale14d: false,
        noProgressComment: eligibleNoProgressComment(),
      }),
    ]
    const filtered = model(rows, { view: 'no-progress', q: 'beta' })
    expect(filtered.rows.map((row) => row.issueKey)).toEqual(['BCIN-9373'])
    expect(filtered.summaries['No progress ≥14 days'].count).toBe(2)
    expect(filtered.summaries['No progress ≥14 days'].issueKeys.toSorted()).toEqual([
      'BCIN-9373', 'BCVE-10124',
    ])
  })

  it('forwards a validated noProgressEvidence envelope and synthesizes refresh-needed when missing', () => {
    const complete = model([], {}, {
      noProgressEvidence: {
        schemaVersion: 'no-progress-evidence/v1',
        status: 'complete',
        incompleteCount: 0,
        asOf: '2026-09-15T01:00:06.602Z',
      },
    })
    expect(complete.noProgressEvidence).toEqual({
      schemaVersion: 'no-progress-evidence/v1',
      status: 'complete',
      incompleteCount: 0,
      asOf: '2026-09-15T01:00:06.602Z',
    })
    const oldEmpty = buildTriageViewModel({
      projection: { rows: [], health: { status: 'ok', freshness: '2026-09-15T01:00:06.602Z' } },
    })
    expect(oldEmpty.noProgressEvidence).toEqual({
      schemaVersion: 'no-progress-evidence/v1',
      status: 'refresh-needed',
      incompleteCount: 0,
      asOf: null,
    })
    const oldNonempty = model([sourceRow(), sourceRow({ issueKey: 'BCFR-2' })])
    expect(oldNonempty.noProgressEvidence).toEqual({
      schemaVersion: 'no-progress-evidence/v1',
      status: 'refresh-needed',
      incompleteCount: 2,
      asOf: null,
    })
  })

  it('forwards noProgressComment on presentation rows without changing lastUpdate.at', () => {
    const asOf = '2026-09-15T01:00:06.602Z'
    const lastCommentAt = '2026-09-01T01:00:06.602Z'
    const updatedAt = '2026-09-14T18:22:00.000Z'
    const dto = eligibleNoProgressComment({
      ageDays: 14, lastCommentAt, basisAt: lastCommentAt, asOf,
    })
    const view = model([sourceRow({
      issueKey: 'BCIN-9373',
      updatedAt,
      noProgressComment: dto,
    })], { view: 'no-progress' })
    expect(view.rows[0].noProgressComment).toEqual(dto)
    expect(view.rows[0].lastUpdate.at).toBe(updatedAt)
    expect(view.rows[0].lastUpdate.at).not.toBe(lastCommentAt)
  })
})
