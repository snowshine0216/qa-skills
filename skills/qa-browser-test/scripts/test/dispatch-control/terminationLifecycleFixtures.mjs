import { join } from 'node:path'
import { dispatchIdentity } from '../../lib/dispatch-control/dispatchAttemptIdentity.mjs'
import {
  ensureTerminationRequest,
  readRuntimeBinding,
  recordRuntimeBinding,
  recordTerminationReceipt,
} from '../../lib/dispatch-control/runtimeTerminationLedger.mjs'

const REQUEST_DIGEST = 'c'.repeat(64)

export function withDispatchIdentity(record) {
  const kind = record.unit_kind === 'standalone'
    ? 'standalone_file'
    : (record.unit_kind ?? 'scenario')
  return {
    ...record,
    dispatch_identity: dispatchIdentity({
      kind, unitId: record.unit_id, generation: record.generation,
      requestDigest: REQUEST_DIGEST,
    }),
  }
}

export async function installTerminationEvidence(runDir, sourceRecord, times = {}) {
  const record = sourceRecord.dispatch_identity
    ? sourceRecord
    : withDispatchIdentity(sourceRecord)
  const binding = await installRuntimeBinding(runDir, record, times)
  const identity = record.dispatch_identity
  const requested = await ensureTerminationRequest({
    runDir, identity, binding,
    requestedAt: times.requestedAt ?? '2026-08-25T09:45:00.000Z',
  })
  await recordTerminationReceipt({
    runDir, identity, binding, terminationRequest: requested.request,
    runtime: binding.runtime, taskHandle: binding.task_handle, outcome: 'terminated',
    terminatedAt: times.terminatedAt ?? '2026-08-25T09:45:01.000Z',
  })
  return record
}

export async function installRuntimeBinding(runDir, sourceRecord, times = {}) {
  const record = sourceRecord.dispatch_identity
    ? sourceRecord
    : withDispatchIdentity(sourceRecord)
  const identity = record.dispatch_identity
  const manifestPath = record.manifest_path ?? join(runDir, 'spawn_manifest_fixture.json')
  await recordRuntimeBinding({
    runDir, identity, runtime: 'codex', taskHandle: `task-${record.unit_id}-${record.generation}`,
    manifestPath, requestIndex: record.request_index ?? 0,
    spawnedAt: times.spawnedAt ?? '2026-08-25T09:00:00.000Z',
    boundAt: times.boundAt ?? '2026-08-25T09:00:01.000Z',
  })
  return readRuntimeBinding({ runDir, identity })
}
