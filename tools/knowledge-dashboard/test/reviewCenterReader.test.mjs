import { describe, expect, it } from 'vitest'
import { createReviewCenterReader } from '../lib/reviewCenterReader.mjs'

const artifacts = [
  { artifact_id: 'proposal:current', digest: 'sha256:current', status: 'draft', kind: 'staging-proposal', title: 'Current proposal', path: 'staging/current.json' },
  { artifact_id: 'proposal:queued', digest: 'sha256:queued', status: 'needs-review', kind: 'staging-proposal', title: 'Queued proposal', path: 'staging/queued.json' },
]

const reviewState = [{
  artifact_id: 'proposal:queued', artifact_digest: 'sha256:queued', source_path: 'staging/queued.json',
  projected_status: 'changes-requested', comment: 'Add source evidence.', actor: 'qa-owner',
  updated_at: '2026-08-07T02:00:00.000Z', evidence_refs: ['journey:decision'],
}]

const feedback = [
  { event_id: 'feedback:old', artifact_id: 'proposal:current', artifact_digest: 'sha256:old', reviewer: 'reviewer-a', note: 'Old feedback.', created_at: '2026-08-07T01:00:00.000Z', status: 'pending' },
  { event_id: 'feedback:new', artifact_id: 'proposal:current', artifact_digest: 'sha256:current', reviewer: 'reviewer-b', note: 'Current feedback.', created_at: '2026-08-07T03:00:00.000Z', status: 'pending' },
]

const journal = [
  { event_id: 'journey:sync', type: 'sync.completed', actor: 'sync-engine', created_at: '2026-08-07T04:00:00.000Z' },
  { event_id: 'journey:old', type: 'review.approved', artifact_id: 'proposal:current', artifact_digest: 'sha256:old', actor: 'qa-owner', reason: 'Old decision.', created_at: '2026-08-07T01:00:00.000Z', evidence_refs: ['source:old'] },
  { event_id: 'journey:decision', type: 'review.change-requested', artifact_id: 'proposal:queued', artifact_digest: 'sha256:queued', actor: 'qa-owner', reason: 'Add source evidence.', created_at: '2026-08-07T02:00:00.000Z', evidence_refs: ['feedback:new'] },
]

const roots = {
  knowledgeRoot: '/workspace/knowledge', stateRoot: '/workspace/output/knowledge-dashboard',
  reviewStateRoot: '/workspace/output/knowledge-dashboard/review-state',
}

describe('review center reader', () => {
  it('projects grouped queue rows, digest-bound feedback, human decisions, filters, and local evidence paths', () => {
    const reader = createReviewCenterReader({ artifacts, reviewState, feedback, journal, roots })

    expect(reader.readQueue().map(row => row.artifact_id)).toEqual(['proposal:queued', 'proposal:current'])
    expect(reader.readQueue({ status: 'changes-requested' })).toEqual([expect.objectContaining({
      artifact_id: 'proposal:queued', artifact_digest: 'sha256:queued', visible_status: 'changes-requested',
      latest_comment: 'Add source evidence.', actor: 'qa-owner', current: true,
      evidence: expect.objectContaining({ artifact_path: '/workspace/knowledge/staging/queued.json', review_state_path: '/workspace/output/knowledge-dashboard/review-state/current.json' }),
    })])
    expect(reader.readQueue({ artifact_id: 'proposal:current', current: true })).toEqual([expect.objectContaining({ artifact_id: 'proposal:current', visible_status: 'draft' })])
    expect(reader.readFeedback().map(row => row.event_id)).toEqual(['feedback:new', 'feedback:old'])
    expect(reader.readFeedback({ current: false })).toEqual([expect.objectContaining({
      event_id: 'feedback:old', artifact_id: 'proposal:current', artifact_digest: 'sha256:old',
      current: false, state: 'stale', evidence: expect.objectContaining({ feedback_path: '/workspace/output/knowledge-dashboard/feedback/feedback-events.jsonl' }),
    })])
    expect(reader.readDecisions().map(row => row.event_id)).toEqual(['journey:decision', 'journey:old'])
    expect(reader.readDecisions({ status: 'changes-requested', current: true })).toEqual([expect.objectContaining({
      event_id: 'journey:decision', current: true, state: 'current',
      evidence: expect.objectContaining({ journal_path: '/workspace/output/knowledge-dashboard/journal/events.jsonl' }),
    })])
    expect(reader.summary()).toEqual({
      counts: { draft: 1, 'needs-review': 0, 'needs-process': 0, 'changes-requested': 1, published: 0, processed: 0, rejected: 0 },
      attention_count: 1,
    })
  })
})
