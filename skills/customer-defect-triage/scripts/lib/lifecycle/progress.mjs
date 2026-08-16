import { eventTime, toEpochMs } from './identity.mjs'

const QUALIFYING_KINDS = new Set([
  'status_transition', 'resolution_transition', 'assignee_change', 'processed_by_change',
  'reproduction_transition', 'information_request_transition', 'blocker_transition',
  'human_progress_comment', 'qe_progress_comment', 'accepted_automated_progress', 'progress_comment',
])
const QUALIFYING_FIELDS = new Set(['status', 'resolution', 'assignee', 'processedBy'])
const QUALIFYING_OUTCOMES = new Set([
  'confirmed', 'not_reproduced', 'environment_blocked', 'information_requested',
  'root_cause_identified', 'workaround_identified', 'progress',
])
const NON_QUALIFYING_KINDS = new Set([
  'scheduler_fetch', 'jira_updated', 'updated', 'cosmetic', 'formatting',
  'unchanged_model_rerun', 'model_rerun', 'teams_delivery', 'feishu_delivery',
  'delivery', 'warning_acknowledgement',
])

const isHumanOrQe = (authorKind) => authorKind === 'human' || authorKind === 'qe'

const isConcreteProgress = (event) => QUALIFYING_KINDS.has(event.kind) || QUALIFYING_FIELDS.has(event.field) ||
  QUALIFYING_OUTCOMES.has(event.outcome)

export const isQualifyingProgress = (event) => {
  if (!event || typeof event !== 'object') return false
  if (NON_QUALIFYING_KINDS.has(event.kind) || event.field === 'updated') return false
  if (event.authorKind === 'automation') return event.accepted === true && isConcreteProgress(event)
  if (isHumanOrQe(event.authorKind)) return event.kind === 'progress_comment' || isConcreteProgress(event)
  return isConcreteProgress(event)
}

const laterValue = (current, value) => toEpochMs(value) > toEpochMs(current) ? value : current

export const deriveMeaningfulProgress = ({ enteredAt, events = [], observations = [], commands = [] }) => {
  const laterTimes = [events, observations, commands].flat()
    .filter(isQualifyingProgress)
    .map(eventTime)
    .filter((value) => toEpochMs(value) != null)
  const lastMeaningfulProgressAt = [enteredAt, ...laterTimes]
    .filter((value) => toEpochMs(value) != null)
    .reduce(laterValue, enteredAt)
  return Object.freeze({ lastMeaningfulProgressAt })
}
