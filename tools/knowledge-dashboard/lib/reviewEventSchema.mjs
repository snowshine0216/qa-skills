const SUPPORTED = Object.freeze([1, 2])
const TRANSITIONS = Object.freeze(new Set([
  'review.approved', 'review.rejected', 'review.change-requested', 'review.change-request.retracted',
  'review.promoted',
]))

export const isTransitionEvent = event => TRANSITIONS.has(event?.type)
export const validateReviewEvent = event => {
  if (!event || typeof event !== 'object') throw new Error('Review event must be an object')
  if (!SUPPORTED.includes(event.schema_version)) throw new Error(`Unsupported review event schema version: ${event.schema_version}`)
  if (!event.event_id || !event.type) throw new Error('Review event identity is required')
  // V1 was already emitted without comments and historical status fields. It is
  // immutable and intentionally validated only to its original identity shape.
  if (event.schema_version === 1) return Object.freeze({ ...event })
  if (TRANSITIONS.has(event.type)) {
    if (!event.actor || !(event.comment ?? event.reason) || !event.artifact_id || !event.artifact_digest
      || !event.previous_status || !event.resulting_status || !event.source_path) throw new Error('Human transition requires actor, comment, artifact, digest, source path, and before/after status')
    if (event.type === 'review.promoted' && (!event.reviewed_digest || !event.resulting_digest)) throw new Error('Promotion requires reviewed and resulting digests')
  }
  if (['artifact.feedback', 'retrieval.feedback'].includes(event.type)) {
    if (!event.actor || !event.reason || !event.artifact_id || !event.artifact_digest || !event.submission_status || !event.source_path) throw new Error('Feedback requires actor, comment, artifact, digest, source path, and submission status')
  }
  if (event.type === 'processing.completed' && (!event.run_id || !event.artifact_id || !event.artifact_digest || !event.output_evidence?.length || event.comment)) {
    throw new Error('Machine processing.completed requires run and output evidence without human comment')
  }
  return Object.freeze({ ...event })
}
export const transitionEventTypes = () => [...TRANSITIONS]
