import { appendEvent, readEvents } from '../unit-commit/eventsLogger.mjs'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { readJson } from '../../../../../lib/json-io.mjs'
import { join } from 'node:path'
import { assertLifecycleExplorationAuxiliary } from '../execution-control/auxiliaryWork.mjs'
import { observeOutput } from './outputObservation.mjs'
import { resolveStall } from './stallResolution.mjs'
import { evaluateTerminationFence, inspectExistingTerminationFence } from './terminationFence.mjs'
import { clearStagedScreenshots } from '../unit-commit/screenshotHop.mjs'
import { appendCommitPending, pendingTerminalRecords } from './dispatchTransitionRecovery.mjs'
import { lifecycleAppliedEvent, lifecycleIntent, lifecycleIntentEvent, liveRecordMatchesIntent, performLifecycleIntents, receiptMatchesIntent, sourceCursorMatches, terminationMatchesIntent } from './recordedLifecycleIntent.mjs'
import { activeStageDispatchRecords, addExternalIntent, addLifecycleTransition, addOutcomeEntry, eventKey, isStalled, lifecycleOutcome, pendingStalledStageDispatchRecords, recordKey } from './recordedStageState.mjs'
import { appendStalledAttempt, cleanRecordedStaging, verifySessionClosed } from './recordedLifecycleEffects.mjs'
export { activeStageDispatchRecords, pendingStalledStageDispatchRecords, addLifecycleTransition } from './recordedStageState.mjs'
const fail = (code, message) => Object.assign(new Error(`${code}: ${message}`), { code })
const same = (left, right) => canonicalLeanJson(left) === canonicalLeanJson(right)
async function explorationPublication(runDir, record) {
  if (record.unit_kind !== 'auxiliary') return null
  const manifest = await readJson(join(runDir, 'auxiliary', record.unit_id, 'manifest.json'), null)
  const claimed = record.auxiliary_subtype === 'exploration' || manifest?.subtype === 'exploration'
  if (!claimed) return null
  if (record.auxiliary_subtype !== 'exploration' || manifest?.subtype !== 'exploration') throw fail('EXPLORATION_LIFECYCLE_AUTHORITY_INVALID', 'stage subtype differs from frozen auxiliary')
  const publication = await assertLifecycleExplorationAuxiliary(runDir, manifest, record.generation)
  if (publication.auxiliary.aux_id !== record.unit_id || publication.generation !== record.generation
      || !same(publication.pointer, record.exploration_pointer)) throw fail('EXPLORATION_LIFECYCLE_AUTHORITY_INVALID', 'stage row differs from published pointer')
  return publication
}
function terminationAuthority(publication, termination) {
  if (!publication) return undefined
  if (termination?.status !== 'confirmed') throw fail('EXPLORATION_TERMINATION_AUTHORITY_INVALID', 'confirmed termination is required')
  return Object.freeze({ schema_version: 'qbt-exploration-termination-authority/v1', publication,
    dispatch_identity: termination.identity, runtime_binding: termination.binding, termination_request: termination.request.request,
    termination_request_digest: termination.request.termination_request_digest,
    terminal_actor_receipt: termination.confirmation, outcome: 'terminated', completed_at: termination.confirmation.terminated_at })
}
const observeRecord = (record, observedAt, observationOptions) => observeOutput({
  outputPath: record.output_path, dispatchedAt: record.dispatched_at, observedAt,
  fenceByDispatch: true, ...observationOptions(record),
})
function stallAction(record, publication, observation = { kind: 'stalled' }) {
  if (publication && observation.kind === 'stalled') return { kind: 'exhausted' }
  return resolveStall({ observation, attempt: record.generation,
    maxAttempts: record.unit_kind === 'auxiliary' ? 2 : 3,
    unit: record.unit ?? { id: record.unit_id } })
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
async function applyTermination(outcome, input, record, action, termination, publication) {
  if (termination.status !== 'confirmed') {
    const active = addOutcomeEntry(outcome, 'active', record.unit_id)
    return addOutcomeEntry(active, 'termination_required', termination)
  }
  await verifySessionClosed(record, input.close, input.sessionOwnerDir)
  await appendStalledAttempt(input.runDir, record, input.observedAt, input.append)
  await cleanRecordedStaging({ ...input, record })
  if (action.kind === 'retry') return addLifecycleTransition(outcome, 'retries', record)
  if (action.kind === 'exhausted') {
    await input.onExhausted(record, action.syntheticResult, input.observedAt,
      terminationAuthority(publication, termination))
    return addLifecycleTransition(outcome, 'exhausted', record)
  }
  return outcome
}
async function resumeStalled(outcome, input, record) {
  const publication = await explorationPublication(input.runDir, record)
  const action = stallAction(record, publication)
  const termination = publication ? await inspectExistingTerminationFence({ runDir: input.runDir,
    record, requestedAt: input.observedAt }) : null
  if (publication && termination?.status !== 'confirmed') {
    return addOutcomeEntry(addOutcomeEntry(outcome, 'active', record.unit_id), 'termination_required', termination)
  }
  await cleanRecordedStaging({ ...input, record })
  if (action.kind === 'retry') return addLifecycleTransition(outcome, 'retries', record)
  if (action.kind === 'exhausted') {
    await input.onExhausted(record, action.syntheticResult, input.observedAt,
      terminationAuthority(publication, termination))
    return addLifecycleTransition(outcome, 'exhausted', record)
  }
  return outcome
}
async function captureActiveRecord(outcome, input, record) {
  const { runDir, events, observedAt, append, observationOptions, onValid, terminationFence } = input
  const publication = await explorationPublication(runDir, record)
  const existing = await inspectExistingTerminationFence({ runDir, record, requestedAt: observedAt })
  if (existing) {
    const action = stallAction(record, publication)
    if (existing.status !== 'confirmed' || !record.dispatch_identity) {
      return applyTermination(outcome, input, record, action, existing, publication)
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
  const action = stallAction(record, publication, observation)
  if (action.kind === 'wait') return addOutcomeEntry(outcome, 'active', record.unit_id)
  const termination = await terminationFence({ runDir, record, requestedAt: observedAt })
  if (termination.status !== 'confirmed' || !record.dispatch_identity) {
    return applyTermination(outcome, input, record, action, termination, publication)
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
    const exhausted = events.some((event) => isStalled(event) && eventKey(event) === recordKey(record) && event.attempt === record.generation), publication = await explorationPublication(runDir, record); let transition = exhausted ? 'exhausted' : 'commits'
    if (publication) {
      const endings = events.filter((event) => event.kind === 'object_end' && event.object_name === record.unit_id && event.attempt === record.generation); if (endings.length !== 1) throw fail('EXPLORATION_TERMINAL_AUTHORITY_INVALID', 'one terminal event is required')
      if (endings[0].status === 'cancelled') {
        const termination = await inspectExistingTerminationFence({ runDir, record, requestedAt: observedAt }); if (termination?.status !== 'confirmed') {
          outcome = addOutcomeEntry(addOutcomeEntry(outcome, 'active', record.unit_id), 'termination_required', termination); continue }
        if (!exhausted || endings[0].timestamp !== termination.confirmation.terminated_at) throw fail('EXPLORATION_TERMINAL_AUTHORITY_INVALID', 'terminal event differs from termination receipt')
        await onExhausted(record, undefined, observedAt, terminationAuthority(publication, termination))
        transition = 'exhausted'
      } else {
        if (exhausted || !['passed', 'failed', 'blocked', 'inconclusive', 'budget_exhausted'].includes(endings[0].status)) throw fail('EXPLORATION_TERMINAL_AUTHORITY_INVALID', 'terminal outcome differs from pending commit')
        await onValid(record); transition = 'commits'
      }
    }
    outcome = addLifecycleTransition(outcome, transition, record)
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
    const publication = await explorationPublication(runDir, record)
    const actionKind = intent.action?.kind
    if (intent.action_kind !== actionKind || (publication && actionKind !== 'exhausted')) throw fail(
      'EXPLORATION_LIFECYCLE_ACTION_INVALID', 'captured action differs from durable authority')
    const termination = await inspectExistingTerminationFence({ runDir, record, requestedAt: observedAt })
    if (!terminationMatchesIntent(termination, intent)) continue
    if (!receipt.closed?.ok || !receipt.closed?.gone) {
      const error = new Error(`SESSION_NOT_GONE: ${record.session} must be verified gone before retry`)
      error.code = 'SESSION_NOT_GONE'
      error.session = record.session
      throw error
    }
    await appendStalledAttempt(runDir, record, observedAt, append)
    await cleanRecordedStaging({ runDir, record, sessionOwnerDir, clearScreenshots })
    if (actionKind === 'exhausted') {
      await onExhausted(record, intent.action.syntheticResult, observedAt,
        terminationAuthority(publication, termination))
    }
    const bucket = actionKind === 'retry' ? 'retries' : 'exhausted'
    outcome = addLifecycleTransition(outcome, bucket, record)
    await append(runDir, lifecycleAppliedEvent(intent, observedAt))
  }
  return outcome
}
export async function advanceRecordedStageLifecycle(input) {
  const captured = await captureRecordedStageLifecycle(input)
  if (captured.external_intents.length === 0) return captured
  const receipts = await performLifecycleIntents(captured.external_intents, input.close, input.sessionOwnerDir)
  const events = await readEvents(input.runDir)
  const finalized = await finalizeRecordedStageLifecycle({ ...input, events, receipts, capturedOutcome: captured })
  const transitioned = new Set([...finalized.retries, ...finalized.exhausted])
  return lifecycleOutcome({
    commits: captured.commits, retries: finalized.retries, exhausted: finalized.exhausted,
    active: captured.active.filter((id) => !transitioned.has(id)),
    termination_required: captured.termination_required,
  }, [...captured.transition_coordinates, ...finalized.transition_coordinates])
}
