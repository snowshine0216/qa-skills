import { describe, expect, it, vi } from 'vitest'
import { createReviewDecisionService } from '../lib/reviewDecisionService.mjs'

const bundle = {
  bundle_id: 'domain:1', bundle_type: 'domain', bundle_digest: `sha256:${'a'.repeat(64)}`,
  ready: true, application_state: 'not-applied', components: [],
}

describe('review decision service', () => {
  it('appends digest-bound approve, reject, and feedback without applying content', async () => {
    const journal = { append: vi.fn(async event => ({ ...event, event_id: `e-${event.type}` })), read: vi.fn(async () => []) }
    const service = createReviewDecisionService({ bundleReader: { get: vi.fn(async () => bundle) }, journal })
    for (const [decision, reason] of [['approve', 'Verified ready evidence.'], ['reject', 'Incorrect scope'], ['feedback', 'Add privilege coverage']]) {
      const result = await service.decide(bundle.bundle_id, {
        decision, reason, reviewer: 'qa-owner', expected_digest: bundle.bundle_digest,
      })
      expect(result.bundle).toMatchObject({ decision_state: decision, application_state: 'not-applied' })
    }
    expect(journal.append.mock.calls.map(([event]) => event.type)).toEqual(['review.approved', 'review.rejected', 'review.feedback'])
    expect(journal.append.mock.calls.every(([event]) => event.schema_version === 2)).toBe(true)
    expect(journal.append.mock.calls.every(([event]) => (
      event.actor === 'qa-owner'
      && event.reason
      && event.artifact_id === bundle.bundle_id
      && event.artifact_digest === bundle.bundle_digest
      && event.source_path
      && event.previous_status
      && event.resulting_status
    ))).toBe(true)
    expect(journal.append.mock.calls.every(([event]) => !('publish' in event) && !('apply' in event))).toBe(true)
  })

  it('blocks approval when readiness changes before the decision', async () => {
    const service = createReviewDecisionService({
      bundleReader: { get: async () => ({ ...bundle, ready: false, blockers: ['leaf-dispositions-incomplete'] }) },
      journal: { append: vi.fn() },
    })
    await expect(service.decide(bundle.bundle_id, {
      decision: 'approve', reviewer: 'qa-owner', expected_digest: bundle.bundle_digest,
    })).rejects.toThrow(/not ready/i)
  })

  it('emits one stale event when a reviewed bundle digest changes', async () => {
    const events = [{
      event_id: 'decision-1', type: 'review.approved', artifact_id: bundle.bundle_id,
      artifact_digest: bundle.bundle_digest, actor: 'qa-owner', summary: 'approved',
    }]
    const journal = {
      read: vi.fn(async () => events),
      append: vi.fn(async event => { const saved = { ...event, event_id: 'stale-1' }; events.push(saved); return saved }),
    }
    const changed = { ...bundle, bundle_digest: `sha256:${'b'.repeat(64)}` }
    const service = createReviewDecisionService({ bundleReader: { get: async () => changed }, journal })
    expect((await service.list()).map(event => event.type)).toEqual(['review.approved', 'review.stale'])
    await service.list()
    expect(journal.append).toHaveBeenCalledTimes(1)
    expect(journal.append).toHaveBeenCalledWith(expect.objectContaining({ schema_version: 1 }))
  })

  it('rebuilds the persisted projection immediately after an artifact transition', async () => {
    const artifact = { artifact_id: 'proposal:1', digest: 'sha256:one', title: 'Proposal', status: 'needs-review', kind: 'staging-proposal', governable: true }
    const event = { event_id: 'review:1', type: 'review.approved', artifact_id: artifact.artifact_id, artifact_digest: artifact.digest }
    const rebuildProjection = vi.fn(async () => ({ projection: [{ artifact_id: artifact.artifact_id, artifact_digest: artifact.digest, projected_status: 'published' }] }))
    const service = createReviewDecisionService({ journal: { read: async () => [], append: async () => event }, artifactReader: { inventoryPreview: async () => artifact }, rebuildProjection })
    const result = await service.reviewArtifact(artifact.artifact_id, { action: 'approve', reason: 'Reviewed and approved.', expected_digest: artifact.digest, reviewer: 'qa' })
    expect(rebuildProjection).toHaveBeenCalledTimes(2)
    expect(result.review).toMatchObject({ status: 'published', projected: { artifact_id: artifact.artifact_id } })
  })
})
