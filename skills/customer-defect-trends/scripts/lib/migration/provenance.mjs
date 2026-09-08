export function classifyLegacyProvenance({ acceptedAt, draft } = {}) {
  if (acceptedAt != null) return 'legacy-accepted'
  if (draft != null) return 'legacy-draft'
  return 'unknown-origin'
}

export function importLegacyField(input = {}) {
  return {
    value: input.value,
    provenance: input.provenance,
    confidence: null,
    reviewer: null,
    planVersion: null,
    evidenceDigest: null,
  }
}
