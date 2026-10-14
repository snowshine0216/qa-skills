import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'

const DISPATCH_KINDS = new Set(['scenario', 'object', 'standalone_file', 'auxiliary'])
const SHA256_RE = /^[0-9a-f]{64}$/
const SAFE_UNIT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/

export function assertDispatchKind(kind) {
  if (!DISPATCH_KINDS.has(kind)) {
    throw dispatchContractError('DISPATCH_KIND_INVALID', `unsupported dispatch kind "${kind}"`)
  }
  return kind
}

export function assertDispatchUnitId(unitId) {
  if (typeof unitId !== 'string' || !SAFE_UNIT_ID_RE.test(unitId) || unitId === '.' || unitId === '..') {
    throw dispatchContractError('DISPATCH_UNIT_ID_INVALID', `unsafe dispatch unit id "${unitId}"`)
  }
  return unitId
}

export function assertDispatchGeneration(generation) {
  if (!Number.isInteger(generation) || generation < 1) {
    throw dispatchContractError('DISPATCH_GENERATION_INVALID', 'generation must be a positive integer')
  }
  return generation
}

export function assertSha256(value, label) {
  if (typeof value !== 'string' || !SHA256_RE.test(value)) {
    throw dispatchContractError('DISPATCH_DIGEST_INVALID', `${label} must be lowercase SHA-256 hex`)
  }
  return value
}

export function dispatchContractError(code, message) {
  const error = new Error(`${code}: ${message}`)
  error.code = code
  return error
}

export function dispatchIdentity({ kind, unitId, generation, requestDigest }) {
  const attempt = {
    kind: assertDispatchKind(kind),
    unit_id: assertDispatchUnitId(unitId),
    generation: assertDispatchGeneration(generation),
    request_digest: assertSha256(requestDigest, 'requestDigest'),
  }
  const attemptDigest = sha256Bytes(canonicalLeanJson(attempt))
  const dispatchId = `dispatch-${attemptDigest.slice(0, 24)}`
  const dispatchDigest = sha256Bytes(canonicalLeanJson({ ...attempt, dispatch_id: dispatchId }))
  return Object.freeze({
    kind: attempt.kind,
    unit_id: attempt.unit_id,
    generation: attempt.generation,
    dispatch_id: dispatchId,
    dispatch_digest: dispatchDigest,
    request_digest: attempt.request_digest,
  })
}

export function validateDispatchIdentity(identity) {
  if (!identity || typeof identity !== 'object' || Array.isArray(identity)) {
    throw dispatchContractError('DISPATCH_IDENTITY_INVALID', 'identity must be an object')
  }
  const expectedKeys = [
    'dispatch_digest', 'dispatch_id', 'generation', 'kind', 'request_digest', 'unit_id',
  ]
  const actualKeys = Object.keys(identity).sort()
  if (JSON.stringify(actualKeys) !== JSON.stringify(expectedKeys)) {
    throw dispatchContractError('DISPATCH_IDENTITY_INVALID', 'identity fields do not match schema')
  }
  const expected = dispatchIdentity({
    kind: identity.kind,
    unitId: identity.unit_id,
    generation: identity.generation,
    requestDigest: identity.request_digest,
  })
  if (identity.dispatch_id !== expected.dispatch_id || identity.dispatch_digest !== expected.dispatch_digest) {
    throw dispatchContractError('DISPATCH_IDENTITY_INVALID', 'identity digest does not match its coordinates')
  }
  return expected
}
