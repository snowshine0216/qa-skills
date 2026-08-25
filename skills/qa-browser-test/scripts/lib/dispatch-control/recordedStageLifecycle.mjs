import { appendEvent } from '../unit-commit/eventsLogger.mjs'
import { observeOutput } from './outputObservation.mjs'
import { resolveStall } from './stallResolution.mjs'

const identity = (event) => event?.id ?? event?.scenario_id ?? event?.object_name
const isStart = (event) => event?.kind === 'scenario_start' || event?.kind === 'object_start'
const isEnd = (event) => event?.kind === 'scenario_end' || event?.kind === 'object_end'
const isStalled = (event) => event?.kind === 'scenario_attempt_stalled' || event?.kind === 'object_attempt_stalled'
const eventUnitKind = (event) => String(event?.kind).startsWith('scenario_') ? 'scenario' : 'object'
const recordUnitKind = (record) => record.unit_kind === 'scenario' ? 'scenario' : 'object'
const normalizedStage = (stage, unitKind) => stage === 'execution_v3'
  ? 'execution'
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
  return records.filter((record) => active.get(recordKey(record))?.attempt === record.generation)
    .map((record) => ({ ...record, dispatched_at: active.get(recordKey(record)).timestamp }))
}

async function verifyClosed(record, close) {
  if (!record.session) return
  const result = await close({ session: record.session })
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
  })
}

async function observeRecord(record, observedAt, observationOptions) {
  return observeOutput({
    outputPath: record.output_path, dispatchedAt: record.dispatched_at, observedAt,
    fenceByDispatch: true, ...observationOptions(record),
  })
}

export async function advanceRecordedStageLifecycle({
  runDir, records, events, observedAt, observationOptions,
  close, onValid, onExhausted, append = appendEvent,
}) {
  const outcome = { commits: [], retries: [], exhausted: [], active: [] }
  for (const record of activeStageDispatchRecords(records, events)) {
    const observation = await observeRecord(record, observedAt, observationOptions)
    if (observation.kind === 'valid') {
      await onValid(record, observation)
      outcome.commits.push(record.unit_id)
      continue
    }
    const action = resolveStall({
      observation, attempt: record.generation, maxAttempts: 3,
      unit: record.unit ?? { id: record.unit_id },
    })
    if (action.kind === 'wait') {
      outcome.active.push(record.unit_id)
      continue
    }
    await verifyClosed(record, close)
    await appendStalled(runDir, record, observedAt, append)
    if (action.kind === 'retry') outcome.retries.push(record.unit_id)
    if (action.kind === 'exhausted') {
      await onExhausted(record, action.syntheticResult, observedAt)
      outcome.exhausted.push(record.unit_id)
    }
  }
  return outcome
}
