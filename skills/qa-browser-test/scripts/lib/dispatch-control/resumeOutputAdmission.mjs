import { readEvents } from '../unit-commit/eventsLogger.mjs'
import {
  assertManagedRequestOutputPath, isAttemptResultPath,
  objectContainerDir, scenarioContainerDir, unitResultPath,
} from '../unit-commit/unitContainer.mjs'
import { assessCommitResult } from '../unit-commit/commitResultValidation.mjs'
import { observeOutput } from './outputObservation.mjs'
import { readJson } from '../../../../../lib/json-io.mjs'
import { validatePreparedBatch } from '../batch/preparedBatch.mjs'
import { readStageDispatches } from './stageDispatchLedger.mjs'
import { resolveRecordedSessionOwnerDir } from '../browser-session/sessionOwnerDir.mjs'
import { inspectExistingTerminationFence } from './terminationFence.mjs'
import { underDispatchAdvanceLock } from './dispatchAdvanceLock.mjs'

const terminalKind = (kind) => (kind === 'object' ? 'object_end' : 'scenario_end')
const startKind = (kind) => (kind === 'object' ? 'object_start' : 'scenario_start')
const unitIdOf = (event) => event.id ?? event.scenario_id ?? event.object_name
const eventUnitKind = (event) => String(event.kind).startsWith('scenario_')
  ? 'scenario'
  : (event.unit_kind === 'standalone_file' ? 'standalone_file' : 'object')

function activeStarts(events, kind) {
  const latest = new Map()
  for (const event of events) {
    if (eventUnitKind(event) !== kind) continue
    const unitId = unitIdOf(event)
    if (!unitId) continue
    if (event.kind === startKind(kind)) latest.set(unitId, event)
    if (event.kind === terminalKind(kind) && latest.get(unitId)?.attempt === event.attempt) {
      latest.delete(unitId)
    }
    if (event.kind === `${kind}_attempt_stalled` && latest.get(unitId)?.attempt === event.attempt) {
      latest.delete(unitId)
    }
  }
  return [...latest.values()]
}

function requestMatchesStart(request, kind, event) {
  return request.unit_id === unitIdOf(event) && request.generation === event.attempt
    && request.kind === kind
}

function matchingRequest(requests, kind, event) {
  const matches = requests.filter((request) => requestMatchesStart(request, kind, event))
  return matches.find((request) => request.stage === event.stage) ?? matches.at(-1)
}

function declaredRequestForStart(runDir, requests, kind, event) {
  const matches = requests.filter((request) => requestMatchesStart(request, kind, event))
  if (matches.length === 0) return null
  const eventPath = typeof event.output_path === 'string' && event.output_path.length > 0
    ? event.output_path
    : null
  const exact = eventPath ? matches.filter((request) => request.output_path === eventPath) : []
  const candidates = exact.length > 0 ? exact : matches
  const request = candidates.find((candidate) => candidate.stage === event.stage) ?? candidates.at(-1)
  assertManagedRequestOutputPath(runDir, kind, request)
  if (eventPath !== null && eventPath !== request.output_path) {
    assertManagedRequestOutputPath(runDir, kind, {
      unit_id: unitIdOf(event), generation: event.attempt, output_path: eventPath,
    })
  }
  return request
}

async function readManagedRequests(runDir) {
  const objectRecords = await readStageDispatches(runDir, 'object_creation')
  const classicScenarioRecords = await readStageDispatches(runDir, 'execution')
  const v3ScenarioRecords = await readStageDispatches(runDir, 'execution_v3')
  return [
    ...objectRecords.filter((record) => record.unit_kind === 'object').map((record) => ({ ...record, kind: 'object' })),
    ...classicScenarioRecords.filter((record) => record.unit_kind === 'scenario').map((record) => ({ ...record, kind: 'scenario' })),
    ...v3ScenarioRecords.filter((record) => record.unit_kind === 'scenario').map((record) => ({ ...record, kind: 'scenario' })),
  ]
}

function outputPathFor(runDir, kind, event, preparedRequests, managedRequests) {
  const managed = declaredRequestForStart(runDir, managedRequests, kind, event)
  const prepared = declaredRequestForStart(runDir, preparedRequests, kind, event)
  if (managed) return managed.output_path
  if (prepared) return prepared.output_path
  if (typeof event.output_path === 'string' && event.output_path.length > 0) return event.output_path
  const unitId = unitIdOf(event)
  const container = kind === 'object' ? objectContainerDir(runDir, unitId) : scenarioContainerDir(runDir, unitId)
  return unitResultPath(container)
}

async function admitStart(runDir, kind, event, outputPath, observedAt, sessionOwnerDir) {
  const unitId = unitIdOf(event)
  const observed = await observeOutput({
    outputPath,
    dispatchedAt: event.timestamp,
    observedAt,
    fenceByDispatch: true,
    validate: (result) => assessCommitResult(result, kind),
  })
  if (observed.kind !== 'valid') return null
  const { commitUnit } = await import('../unit-commit/atomicUnitCommit.mjs')
  return commitUnit({
    runDir, kind, unitId, attempt: event.attempt, generation: event.attempt,
    outputPath, sessionOwnerDir,
    parallel: isAttemptResultPath(outputPath, {
      runDir, kind, unitId, generation: event.attempt,
    }),
  })
}

async function admitCurrentGenerationOutputsClaimed(runDir, {
  observedAt = new Date().toISOString(),
  sessionOwnerDir,
} = {}) {
  const events = await readEvents(runDir)
  const prepared = await readJson(`${runDir}/batches/prepared_batch.json`, null)
  const preparedRequests = Array.isArray(prepared?.requests)
    ? prepared.requests.map((request) => ({
        ...request, kind: 'scenario', unit_kind: 'scenario',
        session_owner_dir: prepared.session_owner_dir,
      }))
    : []
  const managedRequests = await readManagedRequests(runDir)
  const starts = ['object', 'scenario'].flatMap((kind) => activeStarts(events, kind).map((event) => ({ kind, event })))
  const hasActivePreparedRequest = starts.some(({ kind, event }) => (
    matchingRequest(preparedRequests, kind, event)
  ))
  if (hasActivePreparedRequest) {
    validatePreparedBatch(prepared)
  }
  // Resolve and validate every active booking before the first commit. A later malformed
  // start therefore cannot leave earlier units partially admitted on the same resume.
  const admissions = starts.map(({ kind, event }) => ({
    kind, event,
    outputPath: outputPathFor(runDir, kind, event, preparedRequests, managedRequests),
    ownerRecord: matchingRequest(managedRequests, kind, event)
      ?? matchingRequest(preparedRequests, kind, event),
  }))
  const effectiveSessionOwnerDir = resolveRecordedSessionOwnerDir(
    admissions.map(({ ownerRecord }) => ownerRecord).filter(Boolean),
    sessionOwnerDir,
    'resume output admission',
  )
  const committed = []
  for (const { kind, event, outputPath, ownerRecord } of admissions) {
    const fenced = ownerRecord?.dispatch_identity
      ? await inspectExistingTerminationFence({ runDir, record: ownerRecord, requestedAt: observedAt })
      : null
    if (fenced) continue
    const result = await admitStart(
      runDir, kind, event, outputPath, observedAt, effectiveSessionOwnerDir,
    )
    if (result) committed.push({ kind, unitId: unitIdOf(event), attempt: event.attempt })
  }
  return committed
}

export function admitCurrentGenerationOutputs(runDir, options = {}) {
  return underDispatchAdvanceLock(runDir, options.dispatchAdvanceClaim, (claim) =>
    admitCurrentGenerationOutputsClaimed(runDir, { ...options, dispatchAdvanceClaim: claim }))
}
