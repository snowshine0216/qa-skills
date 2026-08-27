import { appendEvent } from '../unit-commit/eventsLogger.mjs'
import { observeOutput } from './outputObservation.mjs'
import { resolveStall } from './stallResolution.mjs'
import {
  evaluateTerminationFence, inspectExistingTerminationFence,
} from './terminationFence.mjs'
import { clearStagedScreenshots, screenshotHopPaths } from '../unit-commit/screenshotHop.mjs'
import { resolveSessionOwnerInput } from '../browser-session/sessionOwnerDir.mjs'
import {
  appendCommitPending, pendingTerminalRecords, transitionCoordinate,
} from './dispatchTransitionRecovery.mjs'

const identity = (event) => event?.id ?? event?.scenario_id ?? event?.object_name
const isStart = (event) => event?.kind === 'scenario_start' || event?.kind === 'object_start'
const isEnd = (event) => event?.kind === 'scenario_end' || event?.kind === 'object_end'
const isStalled = (event) => event?.kind === 'scenario_attempt_stalled' || event?.kind === 'object_attempt_stalled'
const eventUnitKind = (event) => String(event?.kind).startsWith('scenario_') ? 'scenario'
  : (event.unit_kind === 'standalone_file' ? 'standalone_file' : 'object')
const recordUnitKind = (record) => record.unit_kind === 'scenario' ? 'scenario'
  : (record.unit_kind === 'standalone' ? 'standalone_file' : 'object')
const normalizedStage = (stage, unitKind) => stage === 'execution_v3' ? 'execution'
  : (stage ?? (unitKind === 'scenario' ? 'execution' : 'object_creation'))
const lifecycleKey = (stage, unitKind, id) => `${normalizedStage(stage, unitKind)}::${unitKind}::${id}`
const eventKey = (event) => lifecycleKey(event.stage, eventUnitKind(event), identity(event))
const recordKey = (record) => lifecycleKey(record.stage, recordUnitKind(record), record.unit_id)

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
    const collision = records.some((candidate) =>
      candidate !== record && recordUnitKind(candidate) === 'object'
        && candidate.stage === record.stage && candidate.unit_id === record.unit_id
        && candidate.generation === record.generation)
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
  const stalled = new Set(events.filter(isStalled)
    .map((event) => `${eventKey(event)}::${event.attempt}`))
  return records.filter((record) => {
    const attemptKey = `${recordKey(record)}::${record.generation}`
    return stalled.has(attemptKey) && !terminal.has(attemptKey)
      && (laterStarts.get(recordKey(record)) ?? 0) <= record.generation
  })
}
async function verifyClosed(record, close, sessionOwnerDir) {
  if (!record.session) return
  const result = await close({
    session: record.session, sessionOwnerDir: record.session_owner_dir ?? sessionOwnerDir,
  })
  if (result.ok && result.gone) return
  const error = new Error(`SESSION_NOT_GONE: ${record.session} must be verified gone before retry`)
  error.code = 'SESSION_NOT_GONE'
  error.session = record.session
  throw error
}
async function appendStalled(runDir, record, observedAt, append) {
  const scenario = record.unit_kind === 'scenario'
  await append(runDir, {
    kind: scenario ? 'scenario_attempt_stalled' : 'object_attempt_stalled',
    stage: scenario ? 'execution' : 'object_creation', id: record.unit_id,
    [scenario ? 'scenario_id' : 'object_name']: record.unit_id,
    attempt: record.generation, timestamp: observedAt,
    ...(record.unit_kind === 'standalone' ? { unit_kind: 'standalone_file' } : {}),
  })
}
async function cleanStaging(runDir, record, sessionOwnerDir, clearScreenshots) {
  if (record.unit_kind === 'standalone') return
  const kind = record.unit_kind === 'scenario' ? 'scenario' : 'object'
  const owner = record.session_owner_dir ?? resolveSessionOwnerInput(sessionOwnerDir, 'stalled attempt cleanup')
  const { writeDir } = screenshotHopPaths({
    sessionOwnerDir: owner, runDir, kind, unitId: record.unit_id,
  })
  await clearScreenshots({ writeDir })
}
async function observeRecord(record, observedAt, observationOptions) {
  return observeOutput({
    outputPath: record.output_path, dispatchedAt: record.dispatched_at, observedAt,
    fenceByDispatch: true, ...observationOptions(record),
  })
}

function stallAction(record) {
  return resolveStall({
    observation: { kind: 'stalled' }, attempt: record.generation, maxAttempts: 3,
    unit: record.unit ?? { id: record.unit_id },
  })
}

function lifecycleOutcome(fields = {}, transitionCoordinates = []) {
  const outcome = { commits: [], retries: [], exhausted: [], active: [],
    termination_required: [], ...fields }
  Object.defineProperty(outcome, 'transition_coordinates', {
    value: transitionCoordinates, enumerable: false,
  })
  return outcome
}

function addOutcomeEntry(outcome, bucket, entry) {
  return lifecycleOutcome(
    { ...outcome, [bucket]: [...outcome[bucket], entry] },
    [...(outcome.transition_coordinates ?? [])],
  )
}

export function addLifecycleTransition(outcome, bucket, record) {
  return lifecycleOutcome(
    { ...outcome, [bucket]: [...outcome[bucket], record.unit_id] },
    [...(outcome.transition_coordinates ?? []), transitionCoordinate(record, bucket)],
  )
}

async function applyTermination(outcome, input, record, action, termination) {
  if (termination.status !== 'confirmed') {
    const active = addOutcomeEntry(outcome, 'active', record.unit_id)
    return addOutcomeEntry(active, 'termination_required', termination)
  }
  await verifyClosed(record, input.close, input.sessionOwnerDir)
  await appendStalled(input.runDir, record, input.observedAt, input.append)
  await cleanStaging(input.runDir, record, input.sessionOwnerDir, input.clearScreenshots)
  if (action.kind === 'retry') return addLifecycleTransition(outcome, 'retries', record)
  if (action.kind === 'exhausted') {
    await input.onExhausted(record, action.syntheticResult, input.observedAt)
    return addLifecycleTransition(outcome, 'exhausted', record)
  }
  return outcome
}

async function resumeStalled(outcome, input, record) {
  const action = stallAction(record)
  await cleanStaging(input.runDir, record, input.sessionOwnerDir, input.clearScreenshots)
  if (action.kind === 'retry') return addLifecycleTransition(outcome, 'retries', record)
  if (action.kind === 'exhausted') {
    await input.onExhausted(record, action.syntheticResult, input.observedAt)
    return addLifecycleTransition(outcome, 'exhausted', record)
  }
  return outcome
}

export async function advanceRecordedStageLifecycle({
  runDir, records, events, observedAt, observationOptions,
  close, onValid, onExhausted, append = appendEvent, sessionOwnerDir,
  terminationFence = evaluateTerminationFence, clearScreenshots = clearStagedScreenshots,
}) {
  let outcome = lifecycleOutcome()
  const transitionInput = {
    runDir, observedAt, close, sessionOwnerDir, append, clearScreenshots, onExhausted,
  }
  for (const record of pendingTerminalRecords(records, events)) {
    const exhausted = events.some((event) => isStalled(event)
      && eventKey(event) === recordKey(record) && event.attempt === record.generation)
    outcome = addLifecycleTransition(outcome, exhausted ? 'exhausted' : 'commits', record)
  }
  for (const record of pendingStalledStageDispatchRecords(records, events)) {
    outcome = await resumeStalled(outcome, transitionInput, record)
  }
  for (const record of activeStageDispatchRecords(records, events)) {
    const existing = await inspectExistingTerminationFence({ runDir, record, requestedAt: observedAt })
    if (existing) {
      outcome = await applyTermination(outcome, transitionInput, record, stallAction(record), existing)
      continue
    }
    const observation = await observeRecord(record, observedAt, observationOptions)
    if (observation.kind === 'valid') {
      await appendCommitPending(runDir, record, observedAt)
      await onValid(record, observation)
      outcome = addLifecycleTransition(outcome, 'commits', record)
      continue
    }
    const action = resolveStall({
      observation, attempt: record.generation, maxAttempts: 3,
      unit: record.unit ?? { id: record.unit_id },
    })
    if (action.kind === 'wait') {
      outcome = addOutcomeEntry(outcome, 'active', record.unit_id)
      continue
    }
    const termination = await terminationFence({ runDir, record, requestedAt: observedAt })
    outcome = await applyTermination(outcome, transitionInput, record, action, termination)
  }
  return outcome
}
