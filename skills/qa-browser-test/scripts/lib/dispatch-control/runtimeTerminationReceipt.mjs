import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { dispatchContractError } from './dispatchAttemptIdentity.mjs'
import {
  assertExactKeys,
  canonicalTimestamp,
  freezeProjection,
  terminationRequestDigest,
  validateTerminationRequest,
} from './runtimeTerminationContract.mjs'

const RECEIPT_KEYS = [
  'schema_version', 'authored_by', 'kind', 'unit_id', 'generation', 'dispatch_id',
  'dispatch_digest', 'request_digest', 'runtime', 'task_handle',
  'termination_request_digest', 'outcome', 'terminated_at',
]

function assertTerminalRuntimeResult(binding, runtime, taskHandle, outcome) {
  if (runtime !== binding.runtime || taskHandle !== binding.task_handle) {
    throw dispatchContractError(
      'TERMINATION_RECEIPT_INVALID', 'runtime result does not match the bound task handle',
    )
  }
  if (outcome !== 'terminated') {
    throw dispatchContractError('TERMINATION_RECEIPT_INVALID', 'outcome must be terminated')
  }
}

export function buildTerminationReceipt({
  binding, terminationRequest, runtime, taskHandle, outcome, terminatedAt,
}) {
  const request = validateTerminationRequest({ binding, request: terminationRequest })
  assertTerminalRuntimeResult(binding, runtime, taskHandle, outcome)
  const terminated = canonicalTimestamp(terminatedAt, 'terminatedAt')
  if (Date.parse(terminated) < Date.parse(request.requested_at)) {
    throw dispatchContractError(
      'TERMINATION_RECEIPT_INVALID', 'terminatedAt must not precede requestedAt',
    )
  }
  const {
    kind, unit_id, generation, dispatch_id, dispatch_digest, request_digest,
  } = binding
  return freezeProjection({
    schema_version: 1,
    authored_by: 'parent',
    kind, unit_id, generation, dispatch_id, dispatch_digest, request_digest,
    runtime, task_handle: taskHandle,
    termination_request_digest: terminationRequestDigest(request),
    outcome,
    terminated_at: terminated,
  })
}

export function receiptDigest(receipt) {
  return sha256Bytes(canonicalLeanJson(receipt))
}

export function validateTerminationReceipt({ binding, terminationRequest, receipt }) {
  assertExactKeys(receipt, RECEIPT_KEYS, 'TERMINATION_RECEIPT')
  const expected = buildTerminationReceipt({
    binding,
    terminationRequest,
    runtime: receipt.runtime,
    taskHandle: receipt.task_handle,
    outcome: receipt.outcome,
    terminatedAt: receipt.terminated_at,
  })
  if (receipt.schema_version !== 1 || receipt.authored_by !== 'parent'
      || canonicalLeanJson(receipt) !== canonicalLeanJson(expected)) {
    throw dispatchContractError(
      'TERMINATION_RECEIPT_INVALID', 'receipt does not match the exact termination request',
    )
  }
  return freezeProjection({
    confirmed: true,
    kind: expected.kind,
    unit_id: expected.unit_id,
    generation: expected.generation,
    dispatch_id: expected.dispatch_id,
    dispatch_digest: expected.dispatch_digest,
    request_digest: expected.request_digest,
    runtime: expected.runtime,
    task_handle: expected.task_handle,
    terminated_at: expected.terminated_at,
    receipt_digest: receiptDigest(expected),
  })
}
