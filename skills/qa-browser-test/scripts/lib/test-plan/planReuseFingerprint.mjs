// Pure: fingerprint-gated static plan reuse. Canonical JSON then sha256.
// hashPlanBytes reuses verifyPlanDigest's createHash('sha256').update(planBytes ?? '').digest('hex').

import { createHash } from 'node:crypto'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { classifyRunInvalidation } from '../run-context/runInvalidation.mjs'

const PAYLOAD_KEYS = Object.freeze([
  'checkpoint_presentation_format', 'checkpoint_generator_contract_version', 'checkpoint_presentation_sha256',
  'coverage_contract_version',
  'env_build_identity',
  'manifest_schema_version',
  'objects_seed_digest',
  'operator_amendment_digest',
  'plan_sha256',
  'scope_expression',
])

export function normalizeScopeExpression(value) {
  const text = typeof value === 'string' ? value.trim() : ''
  return text === '' ? 'all' : text
}

export function hashPlanBytes(planBytes) {
  return createHash('sha256').update(planBytes ?? '').digest('hex')
}

export function fingerprintPayload({
  planSha256,
  scopeExpression,
  objectsSeedDigest,
  operatorAmendmentDigest,
  envBuildIdentity,
  coverageContractVersion,
  manifestSchemaVersion, checkpointPresentationFormat, checkpointGeneratorContractVersion, checkpointPresentationSha256,
} = {}) {
  return {
    ...(checkpointPresentationFormat ? { checkpoint_presentation_format: checkpointPresentationFormat, checkpoint_generator_contract_version: checkpointGeneratorContractVersion ?? null, checkpoint_presentation_sha256: checkpointPresentationSha256 ?? null } : {}),
    coverage_contract_version: coverageContractVersion ?? null,
    env_build_identity: envBuildIdentity ?? null,
    manifest_schema_version: manifestSchemaVersion ?? null,
    objects_seed_digest: objectsSeedDigest ?? '',
    operator_amendment_digest: operatorAmendmentDigest ?? '',
    plan_sha256: planSha256 ?? '',
    scope_expression: normalizeScopeExpression(scopeExpression),
  }
}

export function fingerprintSha256(payload) {
  const body = payload && typeof payload === 'object' ? payload : {}
  const keys = PAYLOAD_KEYS.filter((key) => !key.startsWith('checkpoint_') || Object.hasOwn(body, 'checkpoint_presentation_format'))
  const canonical = Object.fromEntries(keys.map((key) => [key, body[key] ?? null]))
  return createHash('sha256').update(canonicalLeanJson(canonical)).digest('hex')
}

export function sourceIsInvalidated({ run, task, extraMarkerNames, layout } = {}) {
  return classifyRunInvalidation({
    run,
    task,
    entryNames: extraMarkerNames ?? [],
    dirName: layout?.dirName ?? null,
    underRuns: layout?.underRuns === true,
  }).state !== 'active'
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
