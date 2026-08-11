import { describe, expect, it } from 'vitest'
import { createReviewCenterReader } from '../lib/reviewCenterReader.mjs'

const artifacts = [
  {
    artifact_id: 'proposal:current', digest: 'sha256:published', status: 'published', base_status: 'published',
    latest_reason: 'Published by reviewer.', review_actor: 'qa-owner', review_updated_at: '2026-08-07T04:00:00.000Z',
    kind: 'live-article', title: 'Current proposal', source: 'Repository', path: 'domain/current.md', updated_at: '2026-08-07T05:00:00.000Z',
  },
  {
    artifact_id: 'proposal:queued', digest: 'sha256:queued', status: 'changes-requested', base_status: 'needs-review',
    latest_reason: 'Add source evidence.', review_actor: 'qa-owner', review_updated_at: '2026-08-07T02:00:00.000Z',
    kind: 'staging-proposal', title: 'Queued proposal', source: 'Sync', path: 'staging/queued.json', updated_at: '2026-08-07T02:30:00.000Z',
  },
]

const feedback = [
  { event_id: 'feedback:old', artifact_id: 'proposal:current', artifact_digest: 'sha256:old', reviewer: 'reviewer-a', note: 'Old feedback.', created_at: '2026-08-07T01:00:00.000Z', status: 'pending' },
  { event_id: 'feedback:new', type: 'artifact.feedback', artifact_id: 'proposal:current', artifact_digest: 'sha256:published', reviewer: 'reviewer-b', note: 'Current feedback.', created_at: '2026-08-07T03:00:00.000Z', submission_status: 'draft', source_path: 'domain/current.md' },
]

const journal = [
  { event_id: 'journey:sync', type: 'sync.completed', actor: 'sync-engine', created_at: '2026-08-07T04:00:00.000Z' },
  { event_id: 'journey:old', type: 'review.approved', artifact_id: 'proposal:current', artifact_digest: 'sha256:old', actor: 'qa-owner', reason: 'Old decision.', created_at: '2026-08-07T01:00:00.000Z', evidence_refs: ['source:old'] },
  { event_id: 'journey:decision', type: 'review.change-requested', artifact_id: 'proposal:queued', artifact_digest: 'sha256:queued', actor: 'qa-owner', reason: 'Add source evidence.', created_at: '2026-08-07T02:00:00.000Z', evidence_refs: ['feedback:new'] },
  { event_id: 'journey:promoted', type: 'review.promoted', artifact_id: 'proposal:current', artifact_digest: 'sha256:draft', reviewed_digest: 'sha256:draft', resulting_digest: 'sha256:published', actor: 'qa-owner', reason: 'Published by reviewer.', previous_status: 'draft', resulting_status: 'published', source_path: 'domain/current.md', created_at: '2026-08-07T04:00:00.000Z', evidence_refs: ['publication:current'] },
]

const roots = {
  knowledgeRoot: '/workspace/knowledge', stateRoot: '/workspace/output/knowledge-dashboard',
  reviewStateRoot: '/workspace/output/knowledge-dashboard/review-state',
}

describe('review center reader', () => {
  it.each([
    ['draft', ['request-changes', 'reject'], true],
    ['needs-review', ['approve', 'request-changes', 'reject'], true],
    ['changes-requested', ['approve', 'retract-change-request', 'reject'], true],
    ['processed', [], true],
  ])('projects %s eligibility without content', (status, actions, feedbackAllowed) => {
    const promotion_eligibility = Object.freeze({
      eligible: status === 'draft', artifact_id: status, digest: `sha256:${status}`, version: 3, status,
    })
    const [row] = createReviewCenterReader({
      artifacts: [{
        artifact_id: status, digest: `sha256:${status}`, status, version: 3,
        review: {
          projected_status: status, expected_version: 3, current: true,
          available_actions: actions, promotion_eligibility,
        },
        feedback_allowed: feedbackAllowed,
      }],
      roots,
    }).readQueue()

    expect(row).toMatchObject({
      projected_status: status, expected_version: 3, current: true,
      available_actions: actions, feedback_allowed: feedbackAllowed, promotion_eligibility,
    })
    expect(row).not.toHaveProperty('content')
  })

  it('passes the complete canonical projection through Queue without loading artifact bodies', () => {
    const promotion_eligibility = Object.freeze({
      eligible: true, artifact_id: 'draft:one', digest: 'sha256:draft', version: 4, status: 'draft',
    })
    const artifact = Object.freeze({
      artifact_id: 'draft:one', digest: 'sha256:draft', version: 4, status: 'draft',
      review: Object.freeze({
        projected_status: 'draft', expected_version: 4, current: false,
        available_actions: Object.freeze(['request-changes', 'reject']), promotion_eligibility,
      }),
    })

    const [row] = createReviewCenterReader({ artifacts: [artifact], roots }).readQueue()

    expect(row).toMatchObject({
      artifact_id: 'draft:one', artifact_digest: 'sha256:draft', projected_status: 'draft',
      expected_version: 4, current: false, promotion_eligibility,
    })
    expect(row).not.toHaveProperty('content')
  })

  it('uses the canonical projected artifact fields for queue state', () => {
    const reader = createReviewCenterReader({
      artifacts: [{
        artifact_id: 'proposal:projected', digest: 'sha256:projected', status: 'changes-requested',
        base_status: 'needs-review', latest_reason: 'Add current source evidence.',
        review_actor: 'qa-owner', review_updated_at: '2026-08-08T00:00:00.000Z',
        evidence_refs: ['review:receipt'],
        kind: 'staging-proposal', path: 'staging/projected.json', title: 'Projected proposal',
      }],
      roots,
    })

    expect(reader.readQueue()).toEqual([expect.objectContaining({
      artifact_id: 'proposal:projected', visible_status: 'Changes requested',
      latest_comment: 'Add current source evidence.', actor: 'qa-owner',
      updated_at: '2026-08-08T00:00:00.000Z', evidence_refs: ['review:receipt'],
    })])
  })

  it('exposes the inventory filename for queue rows without replacing the semantic title', () => {
    const reader = createReviewCenterReader({
      artifacts: [{
        artifact_id: 'proposal:queue', digest: 'sha256:queue', status: 'needs-review',
        title: 'Semantic queue title', file_name: 'projected-queue.json', path: 'staging/ignored.json',
      }],
      roots,
    })

    expect(reader.readQueue()).toEqual([expect.objectContaining({
      title: 'Semantic queue title', file_name: 'projected-queue.json',
    })])
    expect(reader.readQueue({ query: 'projected-queue.json' })).toHaveLength(1)
  })

  it('re-derives filenames from event source paths for stale and orphan history', () => {
    const reader = createReviewCenterReader({
      artifacts: [{
        artifact_id: 'proposal:current', digest: 'sha256:current', status: 'published',
        title: 'Current semantic title', path: 'domain/current.md',
      }],
      feedback: [{
        event_id: 'feedback:stale', artifact_id: 'proposal:current', artifact_digest: 'sha256:old',
        source_path: 'history/stale-feedback.json', created_at: '2026-08-08T01:00:00.000Z',
      }],
      journal: [{
        event_id: 'decision:orphan', type: 'review.approved', artifact_id: 'proposal:orphan', artifact_digest: 'sha256:old',
        source_path: 'history/orphan-decision.json', created_at: '2026-08-08T02:00:00.000Z',
      }],
      roots,
    })

    expect(reader.readFeedback()[0]).toMatchObject({ title: 'Current semantic title', file_name: 'stale-feedback.json' })
    expect(reader.readDecisions()[0]).toMatchObject({ title: 'proposal:orphan', file_name: 'orphan-decision.json' })
    expect(reader.readFeedback({ query: 'history/stale-feedback.json' })).toHaveLength(1)
    expect(reader.readDecisions({ query: 'history/orphan-decision.json' })).toHaveLength(1)
  })

  it('keeps exact-digest feedback current without a persisted review-state record', () => {
    const reader = createReviewCenterReader({
      artifacts: [artifacts[0]], feedback: [feedback[1]], roots,
    })

    expect(reader.readFeedback()).toEqual([expect.objectContaining({
      event_id: 'feedback:new', current: true, state: 'current',
    })])
  })

  it('projects grouped queue rows, digest-bound feedback, human decisions, filters, and local evidence paths', () => {
    const reader = createReviewCenterReader({ artifacts, feedback, journal, roots })

    expect(reader.readQueue().map(row => row.artifact_id)).toEqual(['proposal:queued', 'proposal:current'])
    expect(reader.readQueue({ status: 'Changes requested' })).toEqual([expect.objectContaining({
      artifact_id: 'proposal:queued', artifact_digest: 'sha256:queued', visible_status: 'Changes requested', status: 'Changes requested',
      latest_comment: 'Add source evidence.', actor: 'qa-owner', current: true,
      evidence: expect.objectContaining({ artifact_path: '/workspace/knowledge/staging/queued.json', review_state_path: '/workspace/output/knowledge-dashboard/review-state/current.json' }),
    })])
    expect(reader.readQueue({ artifact_id: 'proposal:current', current: true })).toEqual([expect.objectContaining({ artifact_id: 'proposal:current', visible_status: 'Published' })])
    expect(reader.readFeedback().map(row => row.event_id)).toEqual(['feedback:new', 'feedback:old'])
    expect(reader.readFeedback({ current: false })).toEqual([expect.objectContaining({
      event_id: 'feedback:old', artifact_id: 'proposal:current', artifact_digest: 'sha256:old',
      current: false, state: 'stale', evidence: expect.objectContaining({ feedback_path: '/workspace/output/knowledge-dashboard/feedback/feedback-events.jsonl' }),
    })])
    expect(reader.readDecisions().map(row => row.event_id)).toEqual(['journey:promoted', 'journey:decision', 'journey:old'])
    expect(reader.readDecisions({ artifact_id: 'proposal:current' })[0]).toMatchObject({ current: true, visible_status: 'Published', comment: 'Published by reviewer.', previous_status: 'Draft', resulting_status: 'Published', reviewed_digest: 'sha256:draft', resulting_digest: 'sha256:published', source_path: 'domain/current.md' })
    expect(reader.readFeedback({ artifact_id: 'proposal:current', kind: 'live-article', author: 'reviewer-b', feedback_type: 'artifact', query: 'current feedback' })).toEqual([expect.objectContaining({ event_id: 'feedback:new', submission_status: 'Draft', source_path: 'domain/current.md' })])
    expect(reader.readDecisions({ status: 'Changes requested', current: true })).toEqual([expect.objectContaining({
      event_id: 'journey:decision', current: true, state: 'current',
      evidence: expect.objectContaining({ journal_path: '/workspace/output/knowledge-dashboard/journal/events.jsonl' }),
    })])
    expect(reader.summary()).toEqual({
      counts: { Draft: 0, 'Needs review': 0, 'Needs process': 0, 'Changes requested': 1, Published: 1, Processed: 0, Rejected: 0 },
      attention_count: 1,
    })
  })

  it('filters each view by source actor text and event time while preserving newest queue order', () => {
    const reader = createReviewCenterReader({ artifacts, feedback, journal, roots })
    expect(reader.readQueue({ source: 'Repository', actor: 'qa-owner', query: 'published reviewer' }).map(row => row.artifact_id)).toEqual(['proposal:current'])
    expect(reader.readFeedback({ source: 'Repository', from: '2026-08-07T02:00:00.000Z', to: '2026-08-07T04:00:00.000Z' }).map(row => row.event_id)).toEqual(['feedback:new'])
    expect(reader.readDecisions({ source: 'Repository', actor: 'qa-owner', action: 'promote', query: 'published reviewer' }).map(row => row.event_id)).toEqual(['journey:promoted'])
  })

  it('retains Feedback status at submission after the artifact is processed', () => {
    const processedArtifacts = artifacts.map(artifact => artifact.artifact_id === 'proposal:current'
      ? { ...artifact, status: 'processed' } : artifact)
    const reader = createReviewCenterReader({
      artifacts: processedArtifacts,
      feedback: [{ ...feedback[1], submission_status: 'needs-process' }], journal, roots,
    })

    expect(reader.readFeedback({ status: 'Needs process' })).toEqual([expect.objectContaining({
      event_id: 'feedback:new', visible_status: 'Needs process', status: 'Needs process', submission_status: 'Needs process',
    })])
    expect(reader.readFeedback({ status: 'Processed' })).toEqual([])
  })

  it.each([
    ['kind', { kind: 'staging-proposal' }, ['proposal:queued']],
    ['display status', { status: 'Changes requested' }, ['proposal:queued']],
    ['legacy slug status', { status: 'changes-requested' }, ['proposal:queued']],
    ['all status', { status: 'all' }, ['proposal:queued', 'proposal:current']],
    ['empty status', { status: '' }, ['proposal:queued', 'proposal:current']],
  ])('filters Queue by %s without exposing internal status keys', (_name, filters, expected) => {
    const reader = createReviewCenterReader({ artifacts, feedback, journal, roots })

    expect(reader.readQueue(filters).map(row => row.artifact_id)).toEqual(expected)
  })

  it('returns all seven exact display labels in summary counts', () => {
    const statuses = ['draft', 'needs-review', 'needs-process', 'changes-requested', 'published', 'processed', 'rejected']
    const inventory = statuses.map((status, index) => ({
      artifact_id: `status:${index}`, digest: `sha256:${index}`, status, kind: 'staging-proposal', title: status,
    }))
    const reader = createReviewCenterReader({ artifacts: inventory, roots })

    expect(reader.summary()).toEqual({
      counts: { Draft: 1, 'Needs review': 1, 'Needs process': 1, 'Changes requested': 1, Published: 1, Processed: 1, Rejected: 1 },
      attention_count: 3,
    })
  })
})
