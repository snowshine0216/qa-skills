// Pure fail-closed schema validation for a parity-map shard document
// (ADR 0025 §6). Extracted from parityMapStore.mjs (batch-1 decomposition) —
// this is the ONLY shape/enum check for a shard's persisted JSON; the I/O
// boundary (parityMapStore.mjs) calls it on every read and pre-write. A
// corrupt persisted answer must never degrade to "unmapped": every failure
// here throws rather than normalizing into a fresh document.
import { VALID_FEATURE_TYPES, VALID_APPLICABILITY, isReferenceHash, isSafeCapabilitySlug } from '../featureRouting/referenceHashing.mjs'

export const PARITY_SHARD_SCHEMA_VERSION = 1

export const fail = (code, detail) => { throw new Error(`${code}: ${detail}`) }

// Pure: shard-document schema. Valid JSON with the wrong shape is a hard failure,
// never a normalization into a fresh document.
export function validateShardDocument(doc, featureId, path) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    fail('PARITY_MAP_SHARD_MALFORMED', `${path} root must be a JSON object`)
  }
  if (doc.schema_version !== PARITY_SHARD_SCHEMA_VERSION) {
    fail('PARITY_MAP_SHARD_SCHEMA_VERSION', `${path} has schema_version ${JSON.stringify(doc.schema_version)} (expected ${PARITY_SHARD_SCHEMA_VERSION})`)
  }
  if (doc.feature_key !== featureId) {
    fail('PARITY_MAP_SHARD_KEY_MISMATCH', `${path} declares feature_key ${JSON.stringify(doc.feature_key)} but is filed under ${featureId}`)
  }
  if (!doc.entry || typeof doc.entry !== 'object' || Array.isArray(doc.entry)) {
    fail('PARITY_MAP_SHARD_MALFORMED', `${path} entry must be a plain object`)
  }
  validateEntry(doc.entry, path)
  return doc.entry
}

// Pure: known decision fields must satisfy their enums/types. Unknown additive
// fields stay allowed and preserved (ADR 0019).
export function validateEntry(entry, path) {
  if (entry.feature_type !== undefined && !VALID_FEATURE_TYPES.includes(entry.feature_type)) {
    fail('PARITY_MAP_INVALID_FEATURE_TYPE', `${path} feature_type ${JSON.stringify(entry.feature_type)} (allowed: ${VALID_FEATURE_TYPES.join('|')})`)
  }
  if (entry.capability_applicability !== undefined && !VALID_APPLICABILITY.includes(entry.capability_applicability)) {
    fail('PARITY_MAP_INVALID_APPLICABILITY', `${path} capability_applicability ${JSON.stringify(entry.capability_applicability)} (allowed: ${VALID_APPLICABILITY.join('|')})`)
  }
  if (entry.legacy_reference !== undefined && entry.legacy_reference !== null && typeof entry.legacy_reference !== 'string') {
    fail('PARITY_MAP_INVALID_REFERENCE', `${path} legacy_reference must be a string or null`)
  }
  if (entry.capability_matrix !== undefined && !isSafeCapabilitySlug(entry.capability_matrix)) {
    fail('PARITY_MAP_INVALID_CAPABILITY_SLUG', `${path} capability_matrix ${JSON.stringify(entry.capability_matrix)} is not a safe slug`)
  }
  if (entry.capability_reference_hash !== undefined && !isReferenceHash(entry.capability_reference_hash)) {
    fail('PARITY_MAP_INVALID_REFERENCE_HASH', `${path} capability_reference_hash must be a lowercase 64-hex sha256`)
  }
  validateDiscoveryRejections(entry.capability_discovery_rejections, path)
}

// Pure (Task 5 round 2): capability_discovery_rejections is a KNOWN field, so
// it is schema-validated rather than passing through as an additive unknown
// (ADR 0019 allows unknowns; it does not require us to leave a known field
// unchecked). Corruption fails closed at the read boundary like every other
// known field — the alternative is a malformed row silently suppressing a
// legitimate proposal forever with no signal.
function validateDiscoveryRejections(rejections, path) {
  if (rejections === undefined) return
  const invalid = `${path} capability_discovery_rejections must be an array of ` +
    '{ slug: <safe-slug>, reference_hash: <lowercase 64-hex sha256> }'
  if (!Array.isArray(rejections)) fail('PARITY_MAP_INVALID_DISCOVERY_REJECTIONS', invalid)
  for (const row of rejections) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) fail('PARITY_MAP_INVALID_DISCOVERY_REJECTIONS', invalid)
    if (!isSafeCapabilitySlug(row.slug) || !isReferenceHash(row.reference_hash)) {
      fail('PARITY_MAP_INVALID_DISCOVERY_REJECTIONS', `${invalid} — got ${JSON.stringify(row)}`)
    }
  }
}
