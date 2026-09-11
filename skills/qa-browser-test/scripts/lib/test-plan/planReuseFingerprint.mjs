// Pure: fingerprint-gated static plan reuse. Canonical JSON then sha256.
// hashPlanBytes reuses verifyPlanDigest's createHash('sha256').update(planBytes ?? '').digest('hex').

import { createHash } from 'node:crypto'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'

const PAYLOAD_KEYS = Object.freeze([
  'coverage_contract_version',
  'env_build_identity',
  'manifest_schema_version',
  'objects_seed_digest',
  'operator_amendment_digest',
  'plan_sha256',
  'selected_ids',
])

function sortedIds(selectedIds) {
  return [...(Array.isArray(selectedIds) ? selectedIds : [])].map(String).sort()
}

function presentText(value) {
  return typeof value === 'string' && value.trim() !== ''
}

export function hashPlanBytes(planBytes) {
  return createHash('sha256').update(planBytes ?? '').digest('hex')
}

export function fingerprintPayload({
  planSha256,
  selectedIds,
  objectsSeedDigest,
  operatorAmendmentDigest,
  envBuildIdentity,
  coverageContractVersion,
  manifestSchemaVersion,
} = {}) {
  return {
    coverage_contract_version: coverageContractVersion ?? null,
    env_build_identity: envBuildIdentity ?? null,
    manifest_schema_version: manifestSchemaVersion ?? null,
    objects_seed_digest: objectsSeedDigest ?? '',
    operator_amendment_digest: operatorAmendmentDigest ?? '',
    plan_sha256: planSha256 ?? '',
    selected_ids: sortedIds(selectedIds),
  }
}

export function fingerprintSha256(payload) {
  const body = payload && typeof payload === 'object' ? payload : {}
  const canonical = Object.fromEntries(PAYLOAD_KEYS.map((key) => [key, body[key] ?? null]))
  return createHash('sha256').update(canonicalLeanJson(canonical)).digest('hex')
}

export function sourceIsInvalidated({ run, task, extraMarkerNames } = {}) {
  if (run?.invalidated === true || task?.invalidated === true) return true
  if (presentText(task?.status_note) || presentText(run?.invalidated_reason)) return true
  return (Array.isArray(extraMarkerNames) ? extraMarkerNames : [])
    .some((name) => typeof name === 'string' && name.startsWith('invalidated-review-'))
}

export function decidePlanReuse({
  flagPresent,
  sourceInvalidated,
  sourceFingerprint,
  destFingerprint,
} = {}) {
  if (!flagPresent) return { reuse: false, skipped_reason: 'flag_absent' }
  if (sourceInvalidated) return { reuse: false, skipped_reason: 'source_invalidated' }
  if (sourceFingerprint !== destFingerprint) {
    return { reuse: false, skipped_reason: 'fingerprint_mismatch' }
  }
  return { reuse: true }
}
