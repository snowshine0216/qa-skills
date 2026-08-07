const SUPPORTED = Object.freeze([1])
const TRANSITIONS = Object.freeze(new Set([
  'review.approved', 'review.rejected', 'review.change-requested', 'review.change-request.retracted',
  'review.promoted',
]))

export const isTransitionEvent = event => TRANSITIONS.has(event?.type)
export const validateReviewEvent = event => {
  if (!event || typeof event !== 'object') throw new Error('Review event must be an object')
  if (!SUPPORTED.includes(event.schema_version)) throw new Error(`Unsupported review event schema version: ${event.schema_version}`)
  if (!event.event_id || !event.type) throw new Error('Review event identity is required')
  if (TRANSITIONS.has(event.type) || event.type === 'review.feedback') {
    if (!event.actor || !(event.comment ?? event.reason) || !event.artifact_id || !event.artifact_digest || !(event.status ?? event.review_status)) throw new Error('Human transition requires actor, comment, artifact, digest, and status')
  }
  if (event.type === 'processing.completed' && (!event.run_id || !event.artifact_id || !event.artifact_digest || !event.output_evidence?.length || event.comment)) {
    throw new Error('Machine processing.completed requires run and output evidence without human comment')
  }
  return Object.freeze({ ...event })
}
export const transitionEventTypes = () => [...TRANSITIONS]
