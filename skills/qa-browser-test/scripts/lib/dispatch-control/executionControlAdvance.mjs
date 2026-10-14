import { readJson } from '../../../../../lib/json-io.mjs'
import { join } from 'node:path'
import { dispatchAuxiliaryWork } from '../execution-control/auxiliaryLifecycle.mjs'
import { runControlTick } from '../execution-control/controlTick.mjs'
import { persistLiveProgress } from '../execution-control/liveProgressRepository.mjs'
import { publishExplorationCharter } from '../exploration/charterPublication.mjs'
import { readExplorationAdmissionControl } from '../exploration/admissionControl.mjs'
import { assertPublishedParentDecisionSources } from '../exploration/publicationAdmission.mjs'
import { readParentDecisionRows } from '../exploration/parentDecisionRepository.mjs'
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

async function publishedExplorationRequests(runDir) {
  const [rows, dispatches] = await Promise.all([readParentDecisionRows(runDir),
    readStageDispatches(runDir, 'execution')])
  const published = rows.filter((row) => row.receipt?.disposition === 'published')
  const requests = []
  for (const row of published) {
    const { aux_id: auxId, generation } = row.receipt
    const booked = dispatches.some((record) => record.unit_kind === 'auxiliary'
      && record.unit_id === auxId && record.generation === generation)
    const terminal = await readJson(join(runDir, 'auxiliary', auxId, 'attempts',
      String(generation), 'terminal_actor_receipt.json'), null)
    if (booked || terminal) continue
    const authority = await assertPublishedParentDecisionSources({ runDir, auxId, generation })
    requests.push({ request_id: `parent-${row.decision.decision_id}`,
      ...authority.auxiliary })
  }
  return requests
}

async function enabledExplorationRequests(runDir) {
  const rows = await readParentDecisionRows(runDir)
  if (!rows.some((row) => row.receipt?.disposition === 'published')) return []
  const control = await readExplorationAdmissionControl(runDir)
  return control.state === 'enabled' ? publishedExplorationRequests(runDir) : []
}

async function materializeAuxiliary(runDir, requests, sessionOwnerDir, afterPrepared) {
  const ready = []
  for (const request of requests ?? []) {
    if (request.subtype === 'exploration') {
      await assertPublishedParentDecisionSources({ runDir, auxId: request.aux_id,
        generation: 1 })
    }
    const { request_id: requestId, ...auxiliary } = request
    const prepared = await dispatchAuxiliaryWork(runDir, {
      schema_version: 'qbt-auxiliary/v1', ...auxiliary,
    }, { sessionOwnerDir })
    await afterPrepared?.(prepared)
    const manifest = await readJson(prepared.manifest_path, null)
    ready.push({ ...prepared, request_id: requestId,
      dispatch_request: manifest?.requests?.[0] ?? null })
  }
  return ready
}

export async function advanceExecutionControlClaimed(input, claim) {
  const { runDir, observedAt, sessionOwnerDir } = input
  const tick = input.controlTick ?? runControlTick
  const control = await tick({ runDir, observedAt, dispatchAdvanceClaim: claim,
    publishCharter: input.publishCharter ?? publishExplorationCharter,
    listExplorationRequests: () => enabledExplorationRequests(runDir) })
  await input._afterControlTick?.(control)
  const terminationRequests = await publishTerminations(runDir, control, observedAt, claim)
  const workReady = await materializeAuxiliary(runDir, control.auxiliary_requests,
    sessionOwnerDir, input._afterAuxiliaryPrepared)
  await persistLiveProgress(runDir, { now: observedAt })
  return { ...control, termination_requests: terminationRequests, work_ready: workReady }
}

export function advanceExecutionControl(input) {
  const normalized = { ...input, observedAt: input.observedAt ?? new Date().toISOString() }
  return underDispatchAdvanceLock(normalized.runDir, normalized.dispatchAdvanceClaim,
    (claim) => advanceExecutionControlClaimed(normalized, claim))
}
