// judgeDispatchReceipt.mjs — pure dispatch-receipt validation and canonical judge-execution identity.
//
// No filesystem I/O in this module. Callers read manifest bytes and receipt JSON from disk and
// pass them in; this module only validates and computes deterministic digests/identities.
// See docs/superpowers/specs/2026-07-14-parity-recall-residual-follow-up-design.md §5.2 for the
// receipt schema (schema_version 1, manifest_sha256, requests[]) and the canonical judge-execution
// identity ({provider_route, resolved_model_id, inference_settings}) that Task 5 compares across
// the main recall receipt and the six calibration receipts.

import { createHash } from 'node:crypto'

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.length > 0
}

function canonicalizeValue(value) {
  if (Array.isArray(value)) return value.map(canonicalizeValue)
  if (isPlainObject(value)) {
    return Object.keys(value)
      .sort()
      .reduce((acc, key) => ({ ...acc, [key]: canonicalizeValue(value[key]) }), {})
  }
  return value
}

/** Deterministic canonical JSON: UTF-8, recursively sorted object keys, preserved array order, no insignificant whitespace. */
export function canonicalJson(value) {
  return JSON.stringify(canonicalizeValue(value))
}

/** Lowercase hex SHA-256 digest of a string or Buffer. Pure in-memory compute — not filesystem I/O. */
export function sha256Hex(stringOrBuffer) {
  return createHash('sha256').update(stringOrBuffer).digest('hex')
}

function readRows(requests, errors) {
  const rowsById = {}
  if (!Array.isArray(requests)) {
    errors.push('receipt.requests must be an array')
    return rowsById
  }
  requests.forEach((row, index) => {
    if (!isPlainObject(row)) {
      errors.push(`request at index ${index} is not an object`)
      return
    }
    const requestId = row.request_id
    if (!isNonEmptyString(requestId)) {
      errors.push(`request at index ${index} is missing a non-empty request_id`)
      return
    }
    if (Object.prototype.hasOwnProperty.call(rowsById, requestId)) {
      errors.push(`duplicate request id: ${requestId}`)
      return
    }
    rowsById[requestId] = row
    if (!isNonEmptyString(row.provider_route)) {
      errors.push(`request ${requestId}: provider_route must be a non-empty string`)
    }
    if (!isNonEmptyString(row.resolved_model_id)) {
      errors.push(`request ${requestId}: resolved_model_id must be a non-empty string`)
    }
    if (!isPlainObject(row.inference_settings)) {
      errors.push(`request ${requestId}: inference_settings must be an object`)
    }
  })
  return rowsById
}

function checkRequestIdCoverage(rowsById, expectedRequestIds, errors) {
  const expected = new Set(expectedRequestIds ?? [])
  const actual = new Set(Object.keys(rowsById))
  for (const id of expected) {
    if (!actual.has(id)) errors.push(`missing request id: ${id}`)
  }
  for (const id of actual) {
    if (!expected.has(id)) errors.push(`unknown request id: ${id}`)
  }
}

function checkManifestDigest(receipt, manifestBytes, errors) {
  const expectedDigest = sha256Hex(manifestBytes)
  if (!isNonEmptyString(receipt.manifest_sha256)) {
    errors.push('receipt.manifest_sha256 must be a non-empty string')
    return
  }
  if (receipt.manifest_sha256 !== expectedDigest) {
    errors.push('receipt.manifest_sha256 does not match the exact manifest bytes')
  }
}

/**
 * Validate a dispatch receipt against expected request ids and exact manifest bytes.
 * Pure: never throws, never mutates `receipt`, accumulates every error it finds and still
 * returns whatever rows were readable (keyed by request_id).
 *
 * @param {object} receipt
 * @param {object} opts
 * @param {string|Buffer} opts.manifestBytes    Exact manifest bytes the receipt should attest to.
 * @param {string[]} opts.expectedRequestIds    Ids the manifest expects exactly one row each for.
 * @returns {{ valid: boolean, errors: string[], rowsById: Record<string, object> }}
 */
export function validateDispatchReceipt(receipt, { manifestBytes, expectedRequestIds }) {
  const errors = []
  const safeReceipt = isPlainObject(receipt) ? receipt : {}
  if (!isPlainObject(receipt)) errors.push('receipt must be an object')

  if (safeReceipt.schema_version !== 1) {
    errors.push(`receipt.schema_version must be 1, got ${JSON.stringify(safeReceipt.schema_version)}`)
  }

  checkManifestDigest(safeReceipt, manifestBytes, errors)

  const rowsById = readRows(safeReceipt.requests, errors)
  checkRequestIdCoverage(rowsById, expectedRequestIds, errors)

  return { valid: errors.length === 0, errors, rowsById }
}

/** Canonical judge-execution identity: exactly {provider_route, resolved_model_id, inference_settings}. */
export function executionIdentity(row) {
  const source = isPlainObject(row) ? row : {}
  return canonicalizeValue({
    provider_route: source.provider_route,
    resolved_model_id: source.resolved_model_id,
    inference_settings: source.inference_settings ?? {},
  })
}

/** SHA-256 digest of the canonical execution identity — the basis for identity equality. */
export function identityDigest(row) {
  return sha256Hex(canonicalJson(executionIdentity(row)))
}

/** True when two receipt rows resolve to the same canonical execution identity. */
export function identitiesEqual(rowA, rowB) {
  return identityDigest(rowA) === identityDigest(rowB)
}
