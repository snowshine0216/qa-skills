import { appendEvent, readEvents } from '../unit-commit/eventsLogger.mjs'

const identity = (event) => event?.id ?? event?.scenario_id ?? event?.object_name
const protocolKind = (value) => value === 'standalone'
  ? 'standalone_file' : (value === 'strategy_object' ? 'object' : value)
const recordKind = (record) => protocolKind(record.unit_kind)
const eventKind = (event) => String(event.kind).startsWith('scenario_')
  ? 'scenario' : protocolKind(event.unit_kind ?? 'object')
const stage = (value, kind) => value === 'execution_v3'
  ? 'execution' : (value ?? (kind === 'scenario' ? 'execution' : 'object_creation'))
const key = (value, kind, id, attempt) => `${stage(value, kind)}::${kind}::${id}::${attempt}`
const recordKey = (record) => key(record.stage, recordKind(record), record.unit_id, record.generation)
const eventKey = (event) => key(event.stage, eventKind(event), identity(event), event.attempt)
const isEnd = (event) => event.kind === 'scenario_end' || event.kind === 'object_end'
const isPending = (event) => event.kind === 'dispatch_commit_pending'
  || event.kind === 'scenario_attempt_stalled' || event.kind === 'object_attempt_stalled'

export async function appendCommitPending(runDir, record, timestamp) {
  const kind = recordKind(record)
  await appendEvent(runDir, {
    kind: 'dispatch_commit_pending', stage: stage(record.stage, kind), attempt: record.generation,
    id: record.unit_id, unit_kind: kind, timestamp,
  })
}

export function pendingTerminalRecords(records, events) {
  const ended = new Set(events.filter(isEnd).map(eventKey))
  const pending = new Set(events.filter(isPending).map(eventKey))
  const resumed = new Set(events.filter((event) => event.kind === 'dispatch_slot_release_resumed').map(eventKey))
  return records.filter((record) => {
    const exact = recordKey(record)
    return ended.has(exact) && pending.has(exact) && !resumed.has(exact)
  })
}

export async function acknowledgeTransitionOutcomes(runDir, outcomes) {
  const exactCoordinates = new Map((outcomes?.transition_coordinates ?? [])
    .map((coordinate) => [key(
      coordinate.stage, protocolKind(coordinate.unit_kind), coordinate.unit_id, coordinate.generation,
    ), coordinate]))
  if (exactCoordinates.size === 0) return
  const events = await readEvents(runDir)
  const resumed = new Set(events.filter((event) => event.kind === 'dispatch_slot_release_resumed').map(eventKey))
  for (const source of events.filter((event) => isPending(event) && exactCoordinates.has(eventKey(event)))) {
    if (resumed.has(eventKey(source))) continue
    const coordinate = exactCoordinates.get(eventKey(source))
    await appendEvent(runDir, {
      kind: 'dispatch_slot_release_resumed', stage: source.stage, attempt: source.attempt,
      id: identity(source), unit_kind: eventKind(source), transition_kind: coordinate.transition_kind,
      timestamp: new Date().toISOString(),
    })
  }
}
export function transitionCoordinate(record, transitionKind) {
  const kind = recordKind(record)
  return Object.freeze({
    stage: stage(record.stage, kind), unit_kind: kind, unit_id: record.unit_id,
    generation: record.generation, transition_kind: transitionKind,
  })
}
