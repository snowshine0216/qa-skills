const SUPPORTED = Object.freeze([1])
const TRANSITIONS = Object.freeze(new Set([
  'review.approved', 'review.rejected', 'review.change-requested', 'review.change-request.retracted',
]))

export const isTransitionEvent = event => TRANSITIONS.has(event?.type)
export const validateReviewEvent = event => {
  if (!event || typeof event !== 'object') throw new Error('Review event must be an object')
  if (!SUPPORTED.includes(event.schema_version)) throw new Error(`Unsupported review event schema version: ${event.schema_version}`)
  if (!event.event_id || !event.artifact_id || !event.artifact_digest || !event.type) throw new Error('Review event identity is required')
  return Object.freeze({ ...event })
}
export const transitionEventTypes = () => [...TRANSITIONS]
