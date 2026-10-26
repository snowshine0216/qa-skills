import { expect, it } from 'vitest'
import { createReminderSnapshot, validReminderSnapshot } from '../../lib/snapshot/reminder.mjs'
import { snapshotId } from '../../lib/snapshot/schema.mjs'
import { buildTriageViewModel } from '../../lib/view/triage.mjs'
import { projection, row } from './fixtures.mjs'

export const schedulingProjection = () => projection([
  row('BCDA-11816', { unscheduled: true, disposition: 'accepted', proposedQePOC: {
    accountId: 'qe-1', displayName: 'QE One' }, proposalConfidence: 0.9,
    proposalWhy: { sentence: 'Matches the dashboard domain' } }),
  row('BCDA-11812', { unscheduled: true, disposition: 'human_review_required',
    abstentionReason: 'missing_evidence' }),
  row('BCDA-1', { unscheduled: true, disposition: 'accepted', processedBy: ['qe-1'] }),
  row('BCDA-2', { unscheduled: true, disposition: 'accepted', latestComment: { authorDisplayName: 'Human Reviewer' } }),
  row('BCDA-3', { unscheduled: true, disposition: 'accepted', inTriage: false, needsAttention: false }),
  row('BCDA-4', { unscheduled: true, disposition: 'accepted', status: { statusCategory: { key: 'done' } } }),
  row('BCDA-5', { unscheduled: true, disposition: 'accepted', scopeAssessment: { verdict: 'out-of-scope' } }),
  row('BCDA-6', { unscheduled: true, disposition: 'accepted', operationalMember: false, liveViewMember: false }),
  row('BCDA-7', { unscheduled: true, disposition: 'accepted', labels: ['yaoli_Q3'] }),
  row('BCDA-8', { unscheduled: true, disposition: 'accepted', recentAssignment: { excludeFromActiveSummaries: true } }),
])

it('pins the same two actionable AI or human scheduling issues as the dashboard, not historical proposals', () => {
  const source = schedulingProjection()
  const snapshot = createReminderSnapshot({ projection: source })
  const expected = ['BCDA-11812', 'BCDA-11816']
  const dashboard = buildTriageViewModel({ projection: source })
  expect(dashboard.attentionRows.map((item) => item.issueKey).toSorted()).toEqual(expected)
  expect(dashboard.attentionCount).toBe(2)
  expect(snapshot.humanReview.map((item) => item.issueKey)).toEqual(expected)
  expect(snapshot.humanReview[1]).toMatchObject({ schedulingKind: 'ai-proposed',
    schedulingExplanation: expect.stringContaining('QE One') })
  expect(snapshot.humanReview[1].schedulingExplanation).toContain('Matches the dashboard domain')
  expect(snapshot.humanReview[0].schedulingKind).toBe('human-review')
  expect(validReminderSnapshot(snapshot)).toBe(true)
})

it('still validates immutable v1 snapshots without the new scheduling explanation fields', () => {
  const current = createReminderSnapshot({ projection: schedulingProjection() })
  const humanReview = current.humanReview.map(({ schedulingKind, schedulingExplanation, ...item }) => item)
  const { id, ...body } = { ...current, humanReview }
  expect(validReminderSnapshot({ ...body, id: snapshotId(body) })).toBe(true)
})

it('keeps actionable bot-only source rows even when they are outside active triage membership', () => {
  const source = projection([row('BCDA-9', { inTriage: false, unscheduled: false,
    comments: [{ author: { accountId: 'jira-app', displayName: 'Jira Integration', accountType: 'app' } }] })])
  const snapshot = createReminderSnapshot({ projection: source })
  expect(snapshot.humanReview.map((item) => item.issueKey)).toEqual(['BCDA-9'])
  expect(buildTriageViewModel({ projection: source }).attentionCount).toBe(1)
})

it.each([{ schedulingKind: 'other' }, { schedulingExplanation: 123 }])('rejects invalid new scheduling metadata: %j', (fields) => {
  const snapshot = createReminderSnapshot({ projection: projection([row('BCDA-1')]) })
  const { id, ...body } = { ...snapshot, humanReview: [{ ...snapshot.humanReview[0], ...fields }] }
  expect(validReminderSnapshot({ ...body, id: snapshotId(body) })).toBe(false)
})
