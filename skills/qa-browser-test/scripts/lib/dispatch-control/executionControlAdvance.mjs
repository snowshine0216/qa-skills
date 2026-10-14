import { readJson } from '../../../../../lib/json-io.mjs'
import { dispatchAuxiliaryWork } from '../execution-control/auxiliaryLifecycle.mjs'
import { runControlTick } from '../execution-control/controlTick.mjs'
import { persistLiveProgress } from '../execution-control/liveProgressRepository.mjs'
import { underDispatchAdvanceLock } from './dispatchAdvanceLock.mjs'
import { publishRuntimeTerminationRequest } from './runtimeTerminationAdapter.mjs'
import { readStageDispatches } from './stageDispatchLedger.mjs'

const STAGES = ['object_creation', 'execution_v3', 'execution']
const protocolKind = (kind) => kind === 'standalone' ? 'standalone_file' : kind

async function dispatchIdentityFor(runDir, requested) {
  const records = (await Promise.all(STAGES.map((stage) => readStageDispatches(runDir, stage)))).flat()
  return records.find((record) => protocolKind(record.unit_kind) === requested.kind
    && record.unit_id === requested.unit_id && record.generation === requested.generation)
    ?.dispatch_identity ?? null
}

async function publishTerminations(runDir, control, observedAt, claim) {
  const published = []
  for (const requested of control.termination_required ?? []) {
    const identity = await dispatchIdentityFor(runDir, requested)
    if (!identity) {
      published.push({ ...requested, status: 'needs_attention', error: 'RUNTIME_BINDING_REQUIRED' })
      continue
    }
    try {
      const receipt = await publishRuntimeTerminationRequest({
        runDir, identity, requestedAt: observedAt, dispatchAdvanceClaim: claim,
      })
      published.push({ ...requested, status: 'published', path: receipt.path,
        created: receipt.created })
    } catch (error) {
      published.push({ ...requested, status: 'needs_attention', error: error.code ?? error.message })
    }
  }
  return published
}

async function materializeAuxiliary(runDir, requests, sessionOwnerDir) {
  const ready = []
  for (const request of requests ?? []) {
    const { request_id: requestId, ...auxiliary } = request
    const prepared = await dispatchAuxiliaryWork(runDir, {
      schema_version: 'qbt-auxiliary/v1', ...auxiliary,
    }, { sessionOwnerDir })
    const manifest = await readJson(prepared.manifest_path, null)
    ready.push({ ...prepared, request_id: requestId,
      dispatch_request: manifest?.requests?.[0] ?? null })
  }
  return ready
}

export async function advanceExecutionControlClaimed(input, claim) {
  const { runDir, observedAt, sessionOwnerDir } = input
  const tick = input.controlTick ?? runControlTick
  const control = await tick({ runDir, observedAt })
  const terminationRequests = await publishTerminations(runDir, control, observedAt, claim)
  const workReady = await materializeAuxiliary(runDir, control.auxiliary_requests, sessionOwnerDir)
  await persistLiveProgress(runDir, { now: observedAt })
  return { ...control, termination_requests: terminationRequests, work_ready: workReady }
}

export function advanceExecutionControl(input) {
  const normalized = { ...input, observedAt: input.observedAt ?? new Date().toISOString() }
  return underDispatchAdvanceLock(normalized.runDir, normalized.dispatchAdvanceClaim,
    (claim) => advanceExecutionControlClaimed(normalized, claim))
}
