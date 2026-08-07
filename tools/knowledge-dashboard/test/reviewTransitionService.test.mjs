import { describe, expect, it } from 'vitest'
import { createReviewTransitionService } from '../lib/reviewTransitionService.mjs'

const artifact = Object.freeze({ artifact_id: 'proposal:one', digest: 'sha256:one', status: 'needs-review', kind: 'staging-proposal', governable: true, version: 2, title: 'One' })
describe('review transition service', () => {
  it('rejects whitespace comments before reserving or appending', async () => {
    const service = createReviewTransitionService({ artifactReader: { inventoryPreview: async () => artifact }, journal: { read: async () => [], append: async () => { throw new Error('must not append') } }, reservations: { run: async () => { throw new Error('must not reserve') } } })
    await expect(service.transition(artifact.artifact_id, { action: 'approve', comment: '  ', actor: 'qa', expected_digest: artifact.digest, expected_status: artifact.status, expected_version: 2, request_id: 'r-1' })).rejects.toThrow(/comment/i)
  })

  it('appends an approval bound to the current digest and version', async () => {
    const appended = []
    const service = createReviewTransitionService({ artifactReader: { inventoryPreview: async () => artifact }, journal: { read: async () => [], append: async event => { appended.push(event); return { ...event, event_id: 'e-1' } } }, reservations: { run: async (_id, _input, operation) => operation({ record: {}, replay: false, save: async () => {} }) } })
    const result = await service.transition(artifact.artifact_id, { action: 'approve', comment: 'Verified source.', actor: 'qa', expected_digest: artifact.digest, expected_status: artifact.status, expected_version: 2, request_id: 'r-1' })
    expect(result).toMatchObject({ status: 'needs-process', event: { type: 'review.approved', reason: 'Verified source.' } })
    expect(appended).toHaveLength(1)
  })
})
