import { MUTATION_GUARDS } from './mutationGuards.mjs'

const includesAny = (values, expected) => (values || []).some((value) => expected.has(value))

const matchesFacets = (row, required = {}) => Object.entries(required).every(([field, values]) => {
  const actual = new Set(row.facets?.[field] || [])
  return values.every((value) => actual.has(value))
})

const rejectionReason = (row, context, disabled) => {
  const cutoff = Date.parse(context.as_of)
  const available = Date.parse(row.available_at)
  const featureKeys = new Set([context.feature_id].filter(Boolean))
  const excludedKeys = new Set(context.excluded_keys || [])
  if (!disabled.has(MUTATION_GUARDS.status) && row.status !== 'approved') return 'status_ineligible'
  if (!disabled.has(MUTATION_GUARDS.temporal) && (!Number.isFinite(available) || available > cutoff)) return 'available_after_cutoff'
  if (!disabled.has(MUTATION_GUARDS.snapshot) && row.knowledge_snapshot_id !== context.knowledge_snapshot_id) return 'snapshot_mismatch'
  if (!disabled.has(MUTATION_GUARDS.sameFeature) && includesAny(row.lineage_keys, featureKeys)) return 'same_feature_lineage'
  if (!disabled.has(MUTATION_GUARDS.excludedKey) && (includesAny(row.lineage_keys, excludedKeys) || includesAny(row.feature_keys, excludedKeys))) return 'excluded_key_lineage'
  if (!disabled.has(MUTATION_GUARDS.facets) && !matchesFacets(row, context.required_facets)) return 'facet_mismatch'
  if (!disabled.has(MUTATION_GUARDS.projection) && row.projection_valid === false) return 'invalid_projection'
  if (!disabled.has(MUTATION_GUARDS.applicability) && row.applies === false) return 'applicability_false'
  return null
}

export function partitionSnapshot(rows, context, mutations = {}) {
  const disabled = new Set(mutations.disabled || [])
  return (rows || []).reduce((result, row) => {
    const reason = rejectionReason(row, context, disabled)
    return reason
      ? { ...result, rejected: [...result.rejected, { ...row, reason }] }
      : { ...result, eligible: [...result.eligible, { ...row }] }
  }, { eligible: [], rejected: [] })
}
