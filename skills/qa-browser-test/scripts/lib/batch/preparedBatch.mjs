// Task 6 (checklist 3, batch orchestration ergonomics, fix A5/A8) — pure record
// builder/validator for `prep-batch`'s deterministic, idempotent output. No I/O here:
// the caller (prepBatch.mjs) resolves every input (manifest content hash, lane mode,
// per-unit prompt/scratch/lane assignment) and this module only shapes + hashes it.
//
// Content-addressed identity: `batch_hash` covers the record's own fields via
// canonicalLeanJson (recursively key-sorted, minified — canonical-json.mjs), so the
// hash is stable under key-insertion-order changes and changes under any field-value
// change (including within a single request). This is the SAME technique
// coverage-contract/manifestFreeze.mjs uses for `content_hash` — a fresh hash is always
// recomputed from current content, never patched in place.
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { resolveSessionOwnerInput } from '../browser-session/sessionOwnerDir.mjs'
import { stampDispatchAttempt } from '../dispatch-control/dispatchRequestIdentity.mjs'
import { validateDispatchIdentity } from '../dispatch-control/dispatchAttemptIdentity.mjs'

export const PREPARED_BATCH_LAYOUT_VERSION = 2

// Pure: shape one caller-supplied request into the canonical on-disk shape. `prompt_sha256`
// is always recomputed here from `prompt` — never trusted from the caller — so the record
// can never carry a prompt/hash pair that disagree.
function buildRequest(request, runDir) {
  const projection = {
    agent_name: 'qa-scenario-executor',
    unit_id: request.unit_id,
    generation: request.generation,
    lane: request.lane ?? null,
    prompt: request.prompt,
    prompt_sha256: sha256Bytes(request.prompt ?? ''),
    output_path: request.output_path,
    scratch_dir: request.scratch_dir,
  }
  if (!request.dispatch_identity) {
    return stampDispatchAttempt(projection, {
      kind: 'scenario', unitId: request.unit_id, generation: request.generation, runDir,
    })
  }
  return {
    ...projection,
    dispatch_identity: validateDispatchIdentity(request.dispatch_identity),
    ...(request.dispatch_evidence ? { dispatch_evidence: { ...request.dispatch_evidence } } : {}),
  }
}

// Pure: sha256 of the record's own canonical-lean-JSON serialization, with `batch_hash`
// itself excluded from what's hashed (a hash can't cover itself). Recomputing this on an
// already-hashed record and comparing is exactly how validatePreparedBatch below checks
// tamper/corruption.
export function computeBatchHash(record) {
  const { batch_hash: _dropped, ...rest } = record ?? {}
  return sha256Bytes(canonicalLeanJson(rest))
}

// Pure: build the canonical prepared-batch record. `requests` must already be ordered by
// manifest/testable unit order — this function preserves array order (order is semantic,
// per canonical-json.mjs's contract) and only normalizes each request's own shape.
export function buildPreparedBatch({ runDir, manifestContentHash = null, laneMode, requests = [], sessionOwnerDir }) {
  const record = {
    layout_version: PREPARED_BATCH_LAYOUT_VERSION,
    manifest_content_hash: manifestContentHash ?? null,
    lane_mode: laneMode,
    session_owner_dir: resolveSessionOwnerInput(sessionOwnerDir, 'buildPreparedBatch'),
    requests: requests.map((request) => buildRequest(request, runDir)),
  }
  return { ...record, batch_hash: computeBatchHash(record) }
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.length > 0
}

function fail(errors, message) {
  errors.push(message)
}

// Pure: per-request structural checks (Step 1 test list: missing fields, duplicated
// unit_ids, a prompt_sha256 that disagrees with its own prompt). Appends onto `errors` and
// returns the request's unit_id (or null when absent) so the caller can track duplicates
// across the whole array.
function validateRequest(request, index, errors) {
  if (!request || typeof request !== 'object') {
    fail(errors, `requests[${index}] must be an object`)
    return null
  }
  if (!isNonEmptyString(request.unit_id)) fail(errors, `requests[${index}].unit_id is required`)
  if (!Number.isInteger(request.generation) || request.generation < 1) {
    fail(errors, `requests[${index}].generation must be a positive integer`)
  }
  if (!isNonEmptyString(request.prompt)) fail(errors, `requests[${index}].prompt is required`)
  if (!isNonEmptyString(request.output_path)) fail(errors, `requests[${index}].output_path is required`)
  if (!isNonEmptyString(request.scratch_dir)) fail(errors, `requests[${index}].scratch_dir is required`)
  if (request.prompt_sha256 !== sha256Bytes(request.prompt ?? '')) {
    fail(errors, `requests[${index}].prompt_sha256 does not match sha256(prompt)`)
  }
  try {
    const exact = validateDispatchIdentity(request.dispatch_identity)
    if (exact.kind !== 'scenario' || exact.unit_id !== request.unit_id
        || exact.generation !== request.generation) {
      fail(errors, `requests[${index}].dispatch_identity does not match its attempt coordinates`)
    }
  } catch (error) {
    fail(errors, `requests[${index}].dispatch_identity is invalid: ${error.message}`)
  }
  return request.unit_id ?? null
}

/**
 * Pure: validate a prepared-batch record. THROWS (never returns false) on the first
 * structural class of defect it finds, after collecting every violation of that class —
 * missing/malformed request fields, a duplicated unit_id, or a batch_hash that does not
 * match the record's own recomputed hash. Mirrors defect-detection/productDefect.mjs's
 * throw-with-code convention rather than coverageValidator.mjs's `{ok, violations}` shape,
 * because a prepared batch is machine-authored (never hand-edited) — any defect here is a
 * caller bug in prepBatch.mjs itself, not an operator-facing report to triage.
 *
 * @throws {Error} with `err.code === 'INVALID_PREPARED_BATCH'` and every collected message
 *   newline-joined into `err.message`.
 */
export function validatePreparedBatch(record) {
  const errors = []
  if (!record || typeof record !== 'object') {
    throwInvalid(['record must be an object'])
  }
  if (record.layout_version !== PREPARED_BATCH_LAYOUT_VERSION) {
    fail(errors, `layout_version must be ${PREPARED_BATCH_LAYOUT_VERSION}`)
  }
  if (record.session_owner_dir !== undefined) {
    try {
      resolveSessionOwnerInput(record.session_owner_dir, 'prepared batch session_owner_dir')
    } catch (error) {
      fail(errors, error.message)
    }
  }
  if (!Array.isArray(record.requests)) {
    fail(errors, 'requests must be an array')
  } else {
    const seen = new Set()
    for (const [index, request] of record.requests.entries()) {
      const unitId = validateRequest(request, index, errors)
      if (unitId === null) continue
      if (seen.has(unitId)) fail(errors, `requests[${index}].unit_id "${unitId}" is duplicated`)
      seen.add(unitId)
    }
  }
  const expectedHash = computeBatchHash(record)
  if (record.batch_hash !== expectedHash) fail(errors, 'batch_hash does not match the record\'s recomputed hash')

  if (errors.length > 0) throwInvalid(errors)
}

function throwInvalid(errors) {
  const err = new Error(`invalid prepared batch:\n  ${errors.join('\n  ')}`)
  err.code = 'INVALID_PREPARED_BATCH'
  err.violations = errors
  throw err
}
