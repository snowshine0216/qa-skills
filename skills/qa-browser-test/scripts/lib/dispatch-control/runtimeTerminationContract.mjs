import { isAbsolute, join, normalize, parse, relative, sep } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import {
  assertDispatchGeneration,
  assertDispatchKind,
  assertDispatchUnitId,
  dispatchContractError,
  validateDispatchIdentity,
} from './dispatchAttemptIdentity.mjs'

const RUNTIMES = new Set(['claude', 'codex', 'copilot', 'general-purpose', 'grok'])
const HANDLE_RE = /^[^\u0000-\u001f\u007f]{1,512}$/

export function assertRunDir(runDir) {
  const normalized = typeof runDir === 'string' ? normalize(runDir) : null
  if (!runDir || !isAbsolute(runDir) || normalized !== runDir || parse(runDir).root === runDir
      || runDir.endsWith(sep)) {
    throw dispatchContractError(
      'DISPATCH_RUN_DIR_INVALID', `runDir "${runDir}" must be a normalized absolute directory`,
    )
  }
  return runDir
}

export function freezeProjection(value) {
  if (Array.isArray(value)) value.forEach(freezeProjection)
  if (value && typeof value === 'object') Object.values(value).forEach(freezeProjection)
  return value && typeof value === 'object' ? Object.freeze(value) : value
}

export function assertExactKeys(value, expected, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw dispatchContractError(`${label}_INVALID`, `${label.toLowerCase()} must be an object`)
  }
  const actual = Object.keys(value).sort()
  if (JSON.stringify(actual) !== JSON.stringify([...expected].sort())) {
    throw dispatchContractError(`${label}_INVALID`, `${label.toLowerCase()} fields do not match schema`)
  }
}

export function canonicalTimestamp(value, label) {
  const parsed = typeof value === 'string' ? Date.parse(value) : Number.NaN
  const canonical = Number.isFinite(parsed) ? new Date(parsed).toISOString() : null
  if (canonical !== value) {
    throw dispatchContractError(
      'RUNTIME_TIMESTAMP_INVALID', `${label} must be an exact canonical UTC ISO timestamp`,
    )
  }
  return canonical
}

function runtimeName(runtime) {
  if (!RUNTIMES.has(runtime)) {
    throw dispatchContractError('RUNTIME_BINDING_INVALID', `unsupported runtime "${runtime}"`)
  }
  return runtime
}

function cancellableHandle(taskHandle) {
  if (typeof taskHandle !== 'string' || !HANDLE_RE.test(taskHandle) || taskHandle.trim() === '') {
    throw dispatchContractError('RUNTIME_BINDING_REQUIRED', 'a nonempty cancellable task handle is required')
  }
  return taskHandle
}

function manifestProvenance(runDir, manifestPath) {
  assertRunDir(runDir)
  const normalized = typeof manifestPath === 'string' ? normalize(manifestPath) : null
  const rel = normalized && isAbsolute(normalized) ? relative(runDir, normalized) : null
  if (!rel || normalized !== manifestPath || isAbsolute(rel) || rel === '..'
      || rel.startsWith(`..${sep}`) || !rel.endsWith('.json')) {
    throw dispatchContractError('RUNTIME_BINDING_INVALID', 'manifestPath must be canonical JSON inside runDir')
  }
  return rel
}

export function buildRuntimeBinding({
  runDir, identity, runtime, taskHandle, manifestPath, requestIndex, spawnedAt, boundAt,
}) {
  const exactIdentity = validateDispatchIdentity(identity)
  const spawned = canonicalTimestamp(spawnedAt, 'spawnedAt')
  const bound = canonicalTimestamp(boundAt, 'boundAt')
  if (Date.parse(bound) < Date.parse(spawned)) {
    throw dispatchContractError('RUNTIME_TIMESTAMP_INVALID', 'boundAt must not precede spawnedAt')
  }
  if (!Number.isInteger(requestIndex) || requestIndex < 0) {
    throw dispatchContractError('RUNTIME_BINDING_INVALID', 'requestIndex must be a nonnegative integer')
  }
  return freezeProjection({
    schema_version: 1,
    ...exactIdentity,
    runtime: runtimeName(runtime),
    task_handle: cancellableHandle(taskHandle),
    manifest_path: manifestProvenance(runDir, manifestPath),
    request_index: requestIndex,
    spawned_at: spawned,
    bound_at: bound,
  })
}

const REQUEST_KEYS = [
  'schema_version', 'kind', 'unit_id', 'generation', 'dispatch_id', 'dispatch_digest',
  'request_digest', 'runtime', 'task_handle', 'binding_digest', 'requested_at',
]

export function runtimeBindingDigest(binding) {
  return sha256Bytes(canonicalLeanJson(binding))
}

export function buildTerminationRequest({ binding, requestedAt }) {
  const requested = canonicalTimestamp(requestedAt, 'requestedAt')
  if (Date.parse(requested) < Date.parse(binding.bound_at)) {
    throw dispatchContractError(
      'TERMINATION_REQUEST_INVALID', 'requestedAt must not precede the runtime binding',
    )
  }
  const {
    kind, unit_id, generation, dispatch_id, dispatch_digest, request_digest, runtime, task_handle,
  } = binding
  return freezeProjection({
    schema_version: 1,
    kind, unit_id, generation, dispatch_id, dispatch_digest, request_digest,
    runtime, task_handle,
    binding_digest: runtimeBindingDigest(binding),
    requested_at: requested,
  })
}

export function validateTerminationRequest({ binding, request }) {
  assertExactKeys(request, REQUEST_KEYS, 'TERMINATION_REQUEST')
  const expected = buildTerminationRequest({ binding, requestedAt: request.requested_at })
  if (request.schema_version !== 1 || canonicalLeanJson(request) !== canonicalLeanJson(expected)) {
    throw dispatchContractError(
      'TERMINATION_REQUEST_INVALID', 'termination request does not match the exact runtime binding',
    )
  }
  return freezeProjection({ ...expected })
}

export function terminationRequestDigest(request) {
  return sha256Bytes(canonicalLeanJson(request))
}

function contractPath(collection, { runDir, kind, unitId, generation }) {
  assertRunDir(runDir)
  assertDispatchKind(kind)
  assertDispatchUnitId(unitId)
  assertDispatchGeneration(generation)
  return join(runDir, 'dispatch', collection, kind, unitId, `attempt-${generation}.json`)
}

export function runtimeBindingPath(input) {
  return contractPath('runtime-bindings', input)
}

export function terminationRequestPath(input) {
  return contractPath('termination-requests', input)
}

export function terminationReceiptPath(input) {
  return contractPath('termination-receipts', input)
}
