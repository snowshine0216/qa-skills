import { describe, expect, it } from 'vitest'
import { validateReviewEvent } from '../lib/reviewEventSchema.mjs'

const human = { schema_version: 1, event_id: 'e1', type: 'review.approved', actor: 'reviewer', comment: 'Looks good.', artifact_id: 'a', artifact_digest: 'sha256:a', status: 'published' }
describe('review event schemas', () => {
  it('accepts versioned human transitions and rejects incomplete ones', () => {
    expect(validateReviewEvent(human)).toMatchObject(human)
    expect(() => validateReviewEvent({ ...human, comment: '' })).toThrow('Human transition')
  })
  it('distinguishes machine processing completion from human comments', () => {
    expect(validateReviewEvent({ schema_version: 1, event_id: 'm1', type: 'processing.completed', run_id: 'run-1', output_evidence: ['output:1'] })).toMatchObject({ type: 'processing.completed' })
    expect(() => validateReviewEvent({ schema_version: 1, event_id: 'm1', type: 'processing.completed', run_id: 'run-1', output_evidence: [], comment: 'manual' })).toThrow('Machine')
  })
})
