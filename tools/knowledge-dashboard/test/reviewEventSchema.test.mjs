import { describe, expect, it } from 'vitest'
import { validateReviewEvent } from '../lib/reviewEventSchema.mjs'
import { reduceReviewState } from '../lib/reviewStateProjection.mjs'

const human = { schema_version: 2, event_id: 'e1', type: 'review.approved', actor: 'reviewer', comment: 'Looks good.', artifact_id: 'a', artifact_digest: 'sha256:a', previous_status: 'needs-review', resulting_status: 'needs-process', source_path: 'staging/a.json' }
describe('review event schemas', () => {
  it('accepts versioned human transitions and rejects incomplete ones', () => {
    expect(validateReviewEvent(human)).toMatchObject(human)
    expect(() => validateReviewEvent({ ...human, comment: '' })).toThrow('Human transition')
  })
  it('distinguishes machine processing completion from human comments', () => {
    expect(validateReviewEvent({ schema_version: 2, event_id: 'm1', type: 'processing.completed', run_id: 'run-1', artifact_id: 'a', artifact_digest: 'sha256:a', output_evidence: ['output:1'] })).toMatchObject({ type: 'processing.completed' })
    expect(() => validateReviewEvent({ schema_version: 2, event_id: 'm1', type: 'processing.completed', run_id: 'run-1', output_evidence: [], comment: 'manual' })).toThrow('Machine')
  })
  it('projects a completed machine run to Processed only when source and output evidence are complete', () => {
    const artifact = { artifact_id: 'a', digest: 'sha256:a', status: 'staged' }
    const completed = { schema_version: 1, event_id: 'm2', type: 'processing.completed', run_id: 'run-1', actor: 'processor', artifact_id: 'a', artifact_digest: 'sha256:a', output_evidence: [{ path: 'domain/a.md', digest: 'sha256:output' }], evidence_refs: ['domain/a.md@sha256:output'] }
    expect(reduceReviewState({ artifact, events: [completed] })).toMatchObject({ projected_status: 'processed', latest_action: 'processing.completed' })
  })
})
