import { appendEvent, readEvents } from '../unit-commit/eventsLogger.mjs'
import { observeOutput } from './outputObservation.mjs'
import { resolveStall } from './stallResolution.mjs'
import {
  evaluateTerminationFence, inspectExistingTerminationFence,
} from './terminationFence.mjs'
import { clearStagedScreenshots } from '../unit-commit/screenshotHop.mjs'
import {
  appendCommitPending, pendingTerminalRecords,
} from './dispatchTransitionRecovery.mjs'
import {
  lifecycleAppliedEvent, lifecycleIntent, lifecycleIntentEvent,
  liveRecordMatchesIntent, performLifecycleIntents, receiptMatchesIntent,
  sourceCursorMatches, terminationMatchesIntent,
} from './recordedLifecycleIntent.mjs'
import {
  activeStageDispatchRecords, addExternalIntent, addLifecycleTransition, addOutcomeEntry,
  eventKey, isStalled, lifecycleOutcome, pendingStalledStageDispatchRecords, recordKey,
} from './recordedStageState.mjs'
import {
  appendStalledAttempt, cleanRecordedStaging, verifySessionClosed,
} from './recordedLifecycleEffects.mjs'

export { activeStageDispatchRecords, pendingStalledStageDispatchRecords } from './recordedStageState.mjs'
export { addLifecycleTransition } from './recordedStageState.mjs'
async function observeRecord(record, observedAt, observationOptions) {
  return observeOutput({
    outputPath: record.output_path, dispatchedAt: record.dispatched_at, observedAt,
    fenceByDispatch: true, ...observationOptions(record),
  })
}

function stallAction(record) {
  return resolveStall({
    observation: { kind: 'stalled' }, attempt: record.generation,
    maxAttempts: record.unit_kind === 'auxiliary' ? 2 : 3,
    unit: record.unit ?? { id: record.unit_id },
  })
}

async function reserveIntent(input, record, action, termination) {
  const existing = input.events.find((event) => event.kind === 'dispatch_lifecycle_intent'
    && event.id === record.unit_id && event.attempt === record.generation
    && event.identity?.dispatch_digest === record.dispatch_identity?.dispatch_digest)
  if (existing && sourceCursorMatches(input.events, existing)) return Object.freeze({ ...existing,
    record: Object.freeze(structuredClone(record)), action: Object.freeze(structuredClone(action)) })
  const intent = lifecycleIntent({ ...input, record, action, termination })
  await input.append(input.runDir, lifecycleIntentEvent(intent))
  return intent
}

async function applyTermination(outcome, input, record, action, termination) {
  if (termination.status !== 'confirmed') {
    const active = addOutcomeEntry(outcome, 'active', record.unit_id)
    return addOutcomeEntry(active, 'termination_required', termination)
  }
  await verifySessionClosed(record, input.close, input.sessionOwnerDir)
  await appendStalledAttempt(input.runDir, record, input.observedAt, input.append)
  await cleanRecordedStaging({ ...input, record })
  if (action.kind === 'retry') return addLifecycleTransition(outcome, 'retries', record)
  if (action.kind === 'exhausted') {
    await input.onExhausted(record, action.syntheticResult, input.observedAt)
    return addLifecycleTransition(outcome, 'exhausted', record)
  }
  return outcome
}

async function resumeStalled(outcome, input, record) {
  const action = stallAction(record)
  await cleanRecordedStaging({ ...input, record })
  if (action.kind === 'retry') return addLifecycleTransition(outcome, 'retries', record)
  if (action.kind === 'exhausted') {
    await input.onExhausted(record, action.syntheticResult, input.observedAt)
    return addLifecycleTransition(outcome, 'exhausted', record)
  }
  return outcome
}

async function captureActiveRecord(outcome, input, record) {
  const { runDir, events, observedAt, append, observationOptions, onValid, terminationFence } = input
  const existing = await inspectExistingTerminationFence({ runDir, record, requestedAt: observedAt })
  if (existing) {
    const action = stallAction(record)
    if (existing.status !== 'confirmed' || !record.dispatch_identity) {
      return applyTermination(outcome, input, record, action, existing)
    }
    return addExternalIntent(outcome,
      await reserveIntent({ runDir, events, observedAt, append }, record, action, existing))
  }
  const observation = await observeRecord(record, observedAt, observationOptions)
  if (observation.kind === 'valid') {
    await appendCommitPending(runDir, record, observedAt)
    await onValid(record, observation)
    return addLifecycleTransition(outcome, 'commits', record)
  }
  const action = resolveStall({ observation, attempt: record.generation,
    maxAttempts: record.unit_kind === 'auxiliary' ? 2 : 3,
    unit: record.unit ?? { id: record.unit_id } })
  if (action.kind === 'wait') return addOutcomeEntry(outcome, 'active', record.unit_id)
  const termination = await terminationFence({ runDir, record, requestedAt: observedAt })
  if (termination.status !== 'confirmed' || !record.dispatch_identity) {
    return applyTermination(outcome, input, record, action, termination)
  }
  return addExternalIntent(outcome,
    await reserveIntent({ runDir, events, observedAt, append }, record, action, termination))
}

export async function captureRecordedStageLifecycle({
  runDir, records, events, observedAt, observationOptions,
  close, onValid, onExhausted, append = appendEvent, sessionOwnerDir,
  terminationFence = evaluateTerminationFence, clearScreenshots = clearStagedScreenshots,
}) {
  let outcome = lifecycleOutcome()
  const transitionInput = { runDir, events, observedAt, observationOptions, close,
    sessionOwnerDir, append, clearScreenshots, onValid, onExhausted, terminationFence }
  for (const record of pendingTerminalRecords(records, events)) {
    const exhausted = events.some((event) => isStalled(event)
      && eventKey(event) === recordKey(record) && event.attempt === record.generation)
    outcome = addLifecycleTransition(outcome, exhausted ? 'exhausted' : 'commits', record)
  }
  for (const record of pendingStalledStageDispatchRecords(records, events)) {
    outcome = await resumeStalled(outcome, transitionInput, record)
  }
  for (const record of activeStageDispatchRecords(records, events)) {
    outcome = await captureActiveRecord(outcome, transitionInput, record)
  }
  return outcome
}

function exactLiveRecord(records, events, intent) {
  return activeStageDispatchRecords(records, events)
    .find((record) => liveRecordMatchesIntent(record, intent))
}

export async function finalizeRecordedStageLifecycle({
  runDir, records, events, observedAt, receipts, capturedOutcome, onExhausted,
  append = appendEvent, sessionOwnerDir, clearScreenshots = clearStagedScreenshots,
}) {
  let outcome = lifecycleOutcome()
  for (const intent of capturedOutcome.external_intents ?? []) {
    const receipt = receipts.find((entry) => entry.intent_id === intent.intent_id)
    const cursorCurrent = sourceCursorMatches(events, intent)
    const record = cursorCurrent && receiptMatchesIntent(receipt, intent)
      && exactLiveRecord(records, events, intent)
    if (!record) continue
    const termination = await inspectExistingTerminationFence({
      runDir, record, requestedAt: observedAt,
    })
    if (!terminationMatchesIntent(termination, intent)) continue
    if (!receipt.closed?.ok || !receipt.closed?.gone) {
      const error = new Error(`SESSION_NOT_GONE: ${record.session} must be verified gone before retry`)
      error.code = 'SESSION_NOT_GONE'
      error.session = record.session
      throw error
    }
    await appendStalledAttempt(runDir, record, observedAt, append)
    await cleanRecordedStaging({ runDir, record, sessionOwnerDir, clearScreenshots })
    if (intent.action.kind === 'exhausted') {
      await onExhausted(record, intent.action.syntheticResult, observedAt)
    }
    const bucket = intent.action.kind === 'retry' ? 'retries' : 'exhausted'
    outcome = addLifecycleTransition(outcome, bucket, record)
    await append(runDir, lifecycleAppliedEvent(intent, observedAt))
  }
  return outcome
}

export async function advanceRecordedStageLifecycle(input) {
  const captured = await captureRecordedStageLifecycle(input)
  if (captured.external_intents.length === 0) return captured
  const receipts = await performLifecycleIntents(
    captured.external_intents, input.close, input.sessionOwnerDir,
  )
  const events = await readEvents(input.runDir)
  const finalized = await finalizeRecordedStageLifecycle({
    ...input, events, receipts, capturedOutcome: captured,
  })
  const transitioned = new Set([...finalized.retries, ...finalized.exhausted])
  return lifecycleOutcome({
    commits: captured.commits, retries: finalized.retries, exhausted: finalized.exhausted,
    active: captured.active.filter((id) => !transitioned.has(id)),
    termination_required: captured.termination_required,
  }, [...captured.transition_coordinates, ...finalized.transition_coordinates])
}
