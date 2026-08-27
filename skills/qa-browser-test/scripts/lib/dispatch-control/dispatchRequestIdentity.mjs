import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { dispatchIdentity, validateDispatchIdentity } from './dispatchAttemptIdentity.mjs'
import {
  runtimeBindingPath, terminationReceiptPath, terminationRequestPath,
} from './runtimeTerminationContract.mjs'

export function normalizeDispatchKind(kind) {
  return kind === 'standalone' ? 'standalone_file' : kind
}

function attemptRequestProjection(request, { kind, unitId, generation }) {
  const envelope = dispatchOf(request)
  const { label: _label, ...semanticArgs } = envelope.args ?? {}
  return {
    kind: normalizeDispatchKind(kind),
    unit_id: unitId,
    generation,
    dispatch: {
      agentName: envelope.agentName ?? request.agent_name ?? null,
      args: Object.keys(semanticArgs).length > 0 ? semanticArgs : { task: request.prompt ?? null },
      ...(envelope.env !== undefined ? { env: envelope.env } : {}),
      ...(envelope.requires_env !== undefined ? { requires_env: envelope.requires_env } : {}),
    },
  }
}

export function dispatchRequestDigest(request, coordinates) {
  return sha256Bytes(canonicalLeanJson(attemptRequestProjection(request, coordinates)))
}

export function stampDispatchAttempt(request, { kind, unitId, generation, runDir }) {
  const normalizedKind = normalizeDispatchKind(kind)
  const identity = dispatchIdentity({
    kind: normalizedKind,
    unitId,
    generation,
    requestDigest: dispatchRequestDigest(request, {
      kind: normalizedKind, unitId, generation,
    }),
  })
  return {
    ...request,
    dispatch_identity: identity,
    ...(runDir ? { dispatch_evidence: dispatchEvidencePaths(runDir, identity) } : {}),
  }
}

export function dispatchEvidencePaths(runDir, identity) {
  const exact = validateDispatchIdentity(identity)
  const input = {
    runDir, kind: exact.kind, unitId: exact.unit_id, generation: exact.generation,
  }
  return Object.freeze({
    runtime_binding_path: runtimeBindingPath(input),
    termination_request_path: terminationRequestPath(input),
    termination_receipt_path: terminationReceiptPath(input),
  })
}

export function dispatchLedgerEvidence(runDir, request) {
  const identity = validateDispatchIdentity(request?.dispatch_identity)
  return Object.freeze({
    dispatch_identity: identity,
    ...dispatchEvidencePaths(runDir, identity),
  })
}

export function validateStampedDispatchAttempt(request) {
  const embedded = validateDispatchIdentity(request?.dispatch_identity)
  const requestGeneration = request?.generation
  const requestUnitId = dispatchOf(request).env?.QA_BROWSER_UNIT_ID
  if ((requestGeneration !== undefined && requestGeneration !== embedded.generation)
      || (requestUnitId !== undefined && requestUnitId !== embedded.unit_id)) {
    const error = new Error('DISPATCH_IDENTITY_INVALID: request coordinates differ from identity')
    error.code = 'DISPATCH_IDENTITY_INVALID'
    throw error
  }
  const recomputed = dispatchIdentity({
    kind: embedded.kind,
    unitId: embedded.unit_id,
    generation: embedded.generation,
    requestDigest: dispatchRequestDigest(request, {
      kind: embedded.kind, unitId: embedded.unit_id, generation: embedded.generation,
    }),
  })
  if (embedded.dispatch_digest !== recomputed.dispatch_digest) {
    const error = new Error('DISPATCH_IDENTITY_INVALID: embedded identity does not match request semantics')
    error.code = 'DISPATCH_IDENTITY_INVALID'
    throw error
  }
  return recomputed
}
