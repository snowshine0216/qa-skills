// Recorder ingress contract (spec R05/R06). Originating owners emit facts as
// they happen; nothing here infers an attempt, outcome or contribution.
export const OWNERS = ['qa-wdio-fix-jobs']
export const SUBSTANTIVE_ACTIVITIES = ['diagnosis', 'solution', 'how-to', 'expected-behavior', 'correction']
const ACTIVITIES = [...SUBSTANTIVE_ACTIVITIES, 'assignment', 'problem-description', 'approval', 'implementation']
const isText = value => typeof value === 'string' && value.trim() !== ''
const isInstant = value => isText(value) && /T.*(?:Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value))
const isAttempt = value => Number.isInteger(value) && value > 0
const oneOf = values => value => values.includes(value)

const KIND_FIELDS = {
  'task-start': { obligation: value => isText(value?.kind) },
  session: { sessionId: isText, parentSessionId: value => value === null || isText(value),
    relation: oneOf(['root', 'child', 'resume', 'handoff']), historyComplete: value => typeof value === 'boolean' },
  'attempt-start': { attempt: isAttempt, cause: oneOf(['initial', 'evaluation-feedback']), sessionId: isText },
  resume: { attempt: isAttempt, sessionId: isText },
  commit: { attempt: isAttempt, revision: isText },
  'ci-rerun': { attempt: isAttempt },
  checkpoint: { attempt: isAttempt, name: isText },
  candidate: { attempt: isAttempt, candidateRevision: isText },
  interruption: { attempt: isAttempt, reason: isText },
  'task-end': { disposition: oneOf(['candidate-produced', 'no-code', 'no-pr', 'failed', 'abandoned']) },
  contribution: { attempt: isAttempt, sessionId: isText, activity: oneOf(ACTIVITIES), contributor: oneOf(['human', 'ai', 'joint', 'unknown']),
    summary: isText, evidenceRef: isText },
  'pr-link': { repository: isText, number: Number.isInteger, relation: oneOf(['delivers', 'replacement', 'backport']) },
}
const OPTIONAL = { 'attempt-start': ['sessionId'], resume: ['sessionId'] }
const ENVELOPE = ['now', 'actor', 'owner', 'taskKey', 'eventId', 'kind', 'eventTime']

export function assertRecorderEvent(event) {
  const fields = KIND_FIELDS[event?.kind]
  if (!fields || !OWNERS.includes(event.owner) || ![event.actor, event.taskKey, event.eventId].every(isText) ||
    !isInstant(event.now) || (event.eventTime !== undefined && !isInstant(event.eventTime))) {
    throw new Error('INVALID_REQUEST')
  }
  const extra = Object.keys(event).filter(key => !ENVELOPE.includes(key) && !Object.hasOwn(fields, key))
  const missing = Object.entries(fields).filter(([key, valid]) => !(OPTIONAL[event.kind]?.includes(key) && event[key] === undefined) &&
    !valid(event[key]))
  if (extra.length > 0 || missing.length > 0) throw new Error('INVALID_REQUEST')
  return event
}
