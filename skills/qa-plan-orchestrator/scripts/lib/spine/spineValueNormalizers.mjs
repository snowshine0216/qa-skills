// Leaf module (no imports) for the two normalizers that MUST agree byte-for-byte
// across the spine pipeline.
//
// They previously could not: spineResolverInputs.mjs imports parseTaxonomyAxisValues
// FROM spineCompletenessContract.mjs, so spineCompletenessContract could not import
// sanitizeSpineValue back — and duplicated it instead ("DUPLICATED ... importing
// back would create a module cycle"). Item 4 adds a third consumer
// (capabilityProvenance), and a per-axis id reconstructed by a drifted copy would
// silently fail to match the id the spine actually carries on disk — i.e. real
// capability consumption would be scored as un-consumed. One definition, imported
// by all three, removes the drift risk rather than documenting it.

// Pure: strip ";" (and adjacent whitespace) from an atomic spine value, collapse
// whitespace, trim. Values are already "|"-split atomic tokens, so a ";" can only
// be lift/source noise — replace with a space (never split), keeping the
// byte-pinned `Iterates:` grammar (ADR 0018) safe.
export function sanitizeSpineValue(value) {
  return String(value ?? '').replace(/\s*;\s*/g, ' ').replace(/\s+/g, ' ').trim()
}

// Pure: coverage-comparison normalizer — lowercase, strip every non-alphanumeric
// char. NO plural strip (that is a heading-join-only concern).
export function normalizeValue(s) {
  return String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
}

// Pure (Task 4B): the value STRING of a dimensions[].values[] entry — legacy
// entries are bare strings; value-metadata entries are objects carrying the
// string under `value`. Every reader that keys/lints/compares on the value
// text goes through this so both shapes stay valid everywhere.
export function spineValueString(entry) {
  if (typeof entry === 'string') return entry
  return typeof entry?.value === 'string' ? entry.value : ''
}

// Pure: distinguish a valid (including empty) value string from the empty
// fallback returned by spineValueString for malformed entries. Callers that
// own validation can therefore fail loud instead of silently discarding bad
// shape data.
export function isSpineValueEntry(entry) {
  return typeof entry === 'string' || (entry !== null && typeof entry === 'object' && typeof entry.value === 'string')
}

// Pure: stable, actionable shape diagnostic shared by the independent
// taxonomy and phase-6 coverage validation boundaries.
export function malformedSpineValueMessage(dimensionId, index) {
  return `dimension "${dimensionId}" value at index ${index} must be a string or an object with a string "value" property`
}

// Pure: the canonical per-axis dimension id. expandPerAxisDimensions generates
// ids with this; capabilityProvenance validates against it. Same function, so a
// stanza axis containing ";" can never produce a mismatch.
export function perAxisDimensionId(stanzaId, axis) {
  return sanitizeSpineValue(`${stanzaId}-${axis}`)
}
