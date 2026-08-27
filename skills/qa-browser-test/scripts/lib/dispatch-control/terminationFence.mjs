import { validateDispatchIdentity } from './dispatchAttemptIdentity.mjs'
import { lstat } from 'node:fs/promises'
import { terminationRequestPath } from './runtimeTerminationContract.mjs'
import {
  ensureTerminationRequest,
  readRuntimeBinding,
  readTerminationConfirmation,
} from './runtimeTerminationLedger.mjs'

const normalizedKind = (record) => record.unit_kind === 'standalone'
  ? 'standalone_file'
  : record.unit_kind

function required(record, identity, error) {
  return Object.freeze({
    status: 'termination_required',
    identity: identity ?? Object.freeze({
      kind: normalizedKind(record), unit_id: record.unit_id, generation: record.generation,
    }),
    reason_code: error?.code ?? 'TERMINATION_EVIDENCE_REQUIRED',
  })
}

function exactRecordIdentity(record) {
  const identity = validateDispatchIdentity(record.dispatch_identity)
  if (identity.kind !== normalizedKind(record)
      || identity.unit_id !== record.unit_id
      || identity.generation !== record.generation) {
    const error = new Error('DISPATCH_IDENTITY_INVALID: record coordinates differ from identity')
    error.code = 'DISPATCH_IDENTITY_INVALID'
    throw error
  }
  return identity
}

export async function evaluateTerminationFence({ runDir, record, requestedAt }) {
  let identity
  try {
    identity = exactRecordIdentity(record)
    const binding = await readRuntimeBinding({ runDir, identity })
    const request = await ensureTerminationRequest({
      runDir, identity, binding, requestedAt: new Date(requestedAt).toISOString(),
    })
    const confirmation = await readTerminationConfirmation({
      runDir, identity, binding, terminationRequest: request.request,
    })
    return Object.freeze({ status: 'confirmed', identity, binding, request, confirmation })
  } catch (error) {
    return required(record, identity, error)
  }
}

export async function inspectExistingTerminationFence({ runDir, record, requestedAt }) {
  try {
    const path = terminationRequestPath({
      runDir, kind: normalizedKind(record), unitId: record.unit_id, generation: record.generation,
    })
    await lstat(path)
  } catch (error) {
    if (error.code === 'ENOENT') return null
    return required(record, null, error)
  }
  return evaluateTerminationFence({ runDir, record, requestedAt })
}
