import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'

const opaque = (prefix, identity) => `${prefix}-${digestValue(identity).slice(0, 40)}`
export const taskIndexName = (owner, taskKey) => `task-${digestValue({ owner, taskKey }).slice(0, 32)}`
export const TASK_INDEX = 'repair-tasks'
export const recorderSourceKey = ({ owner, taskKey, eventId }) => `recorder:${owner}:${taskKey}:${eventId}`

const PAYLOAD_EXCLUDED = ['now', 'actor']

// The immutable event keeps its actual event time (or the call time) apart
// from the store's recordedAt and the retry actor.
export function planRecorderEvent(event) {
  const sourceKey = recorderSourceKey(event)
  const content = Object.fromEntries(Object.entries(event).filter(([key]) => !PAYLOAD_EXCLUDED.includes(key)))
  return { id: opaque('qp-recorder', sourceKey), kind: 'qa-progress-recorder-event', sourceKey,
    payload: { schema: 'qa-progress/v1', type: 'recorder-event', ...content, eventTime: event.eventTime ?? event.now } }
}
