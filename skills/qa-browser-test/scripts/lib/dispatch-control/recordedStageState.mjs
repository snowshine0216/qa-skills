import { transitionCoordinate } from './dispatchTransitionRecovery.mjs'

const identity = (event) => event?.id ?? event?.scenario_id ?? event?.object_name
const isStart = (event) => event?.kind === 'scenario_start' || event?.kind === 'object_start'
const isEnd = (event) => event?.kind === 'scenario_end' || event?.kind === 'object_end'
export const isStalled = (event) => event?.kind === 'scenario_attempt_stalled'
  || event?.kind === 'object_attempt_stalled'
const eventUnitKind = (event) => String(event?.kind).startsWith('scenario_') ? 'scenario'
  : (event.unit_kind === 'standalone_file' ? 'standalone_file' : 'object')
const recordUnitKind = (record) => record.unit_kind === 'scenario' ? 'scenario'
  : (record.unit_kind === 'standalone' ? 'standalone_file' : 'object')
const normalizedStage = (stage, unitKind) => stage === 'execution_v3' ? 'execution'
  : (stage ?? (unitKind === 'scenario' ? 'execution' : 'object_creation'))
const lifecycleKey = (stage, unitKind, id) => `${normalizedStage(stage, unitKind)}::${unitKind}::${id}`
export const eventKey = (event) => lifecycleKey(event.stage, eventUnitKind(event), identity(event))
export const recordKey = (record) => lifecycleKey(record.stage, recordUnitKind(record), record.unit_id)

function activeAttempts(events) {
  const active = new Map()
  for (const event of events) {
    const key = eventKey(event)
    if (isStart(event)) active.set(key, event)
    if ((isEnd(event) || isStalled(event)) && active.get(key)?.attempt === event.attempt) active.delete(key)
  }
  return active
}

export function activeStageDispatchRecords(records, events) {
  const active = activeAttempts(events)
  const activeFor = (record) => {
    const exact = active.get(recordKey(record))
    if (exact || record.unit_kind !== 'standalone') return exact
    const collision = records.some((candidate) => candidate !== record
      && recordUnitKind(candidate) === 'object' && candidate.stage === record.stage
      && candidate.unit_id === record.unit_id && candidate.generation === record.generation)
    return collision ? null : active.get(lifecycleKey(record.stage, 'object', record.unit_id))
  }
  return records.filter((record) => activeFor(record)?.attempt === record.generation)
    .map((record) => ({ ...record, dispatched_at: activeFor(record).timestamp }))
}

export function pendingStalledStageDispatchRecords(records, events) {
  const terminal = new Set(events.filter(isEnd).map((event) => `${eventKey(event)}::${event.attempt}`))
  const laterStarts = new Map()
  for (const event of events.filter(isStart)) {
    laterStarts.set(eventKey(event), Math.max(laterStarts.get(eventKey(event)) ?? 0, event.attempt))
  }
  const stalled = new Set(events.filter(isStalled).map((event) => `${eventKey(event)}::${event.attempt}`))
  return records.filter((record) => {
    const attemptKey = `${recordKey(record)}::${record.generation}`
    return stalled.has(attemptKey) && !terminal.has(attemptKey)
      && (laterStarts.get(recordKey(record)) ?? 0) <= record.generation
  })
}

export function lifecycleOutcome(fields = {}, transitionCoordinates = [], externalIntents = []) {
  const outcome = { commits: [], retries: [], exhausted: [], active: [],
    termination_required: [], ...fields }
  Object.defineProperty(outcome, 'transition_coordinates', {
    value: transitionCoordinates, enumerable: false,
  })
  Object.defineProperty(outcome, 'external_intents', { value: externalIntents, enumerable: false })
  return outcome
}

export function addOutcomeEntry(outcome, bucket, entry) {
  return lifecycleOutcome({ ...outcome, [bucket]: [...outcome[bucket], entry] },
    [...(outcome.transition_coordinates ?? [])], [...(outcome.external_intents ?? [])])
}

export function addLifecycleTransition(outcome, bucket, record) {
  return lifecycleOutcome({ ...outcome, [bucket]: [...outcome[bucket], record.unit_id] },
    [...(outcome.transition_coordinates ?? []), transitionCoordinate(record, bucket)],
    [...(outcome.external_intents ?? [])])
}

export function addExternalIntent(outcome, intent) {
  return lifecycleOutcome({ ...outcome, active: [...outcome.active, intent.identity.unit_id] },
    [...(outcome.transition_coordinates ?? [])], [...outcome.external_intents, intent])
}
