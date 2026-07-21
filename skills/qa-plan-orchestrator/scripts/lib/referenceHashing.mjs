// Reference/slug primitives extracted from featureTypeRouting.mjs (batch-1
// decomposition). Every export here is PURE: no I/O, no logging, no
// mutation. This is the shared vocabulary both declarationParser.mjs (the
// declaration grammar) and featureTypeRouting.mjs (decision resolution)
// depend on, pulled into its own dependency-free module so neither of those
// two ever needs to import the other.
import { createHash } from 'node:crypto'

export const VALID_FEATURE_TYPES = ['parity-port', 'enhancement', 'net-new']
export const VALID_APPLICABILITY = ['required', 'not-applicable', 'unconfirmed']

// A declaration may only assert a decidable applicability; "unconfirmed" is the
// absence of an answer, not an answer.
export const DECLARABLE_APPLICABILITY = ['required', 'not-applicable']

const REFERENCE_HASH_RE = /^[a-f0-9]{64}$/
// Exported (not just used internally) so declarationParser.mjs's unparseable
// slug error message can render the exact same regex literal it always has.
export const SAFE_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,99}$/

export function defaultApplicability(featureType) {
  return featureType === 'net-new' ? 'not-applicable' : 'required'
}

// Pure: the canonical reference normalizer — lowercase, collapse internal
// whitespace, trim. Case/whitespace drift must not re-bind a capability slug.
export function normalizeReference(reference) {
  return String(reference ?? '').toLowerCase().replace(/\s+/g, ' ').trim()
}

// Pure: binds a capability slug to the legacy reference it was researched from.
// Exactly a lowercase 64-hex SHA-256 of the normalized reference.
export function hashCapabilityReference(reference) {
  return createHash('sha256').update(normalizeReference(reference)).digest('hex')
}

export const isReferenceHash = (value) => typeof value === 'string' && REFERENCE_HASH_RE.test(value)
export const isSafeCapabilitySlug = (value) => typeof value === 'string' && SAFE_SLUG_RE.test(value)
