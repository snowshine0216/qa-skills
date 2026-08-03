const productionStatuses = new Set(['reviewed', 'published', 'approved'])

const values = (value) => Array.isArray(value) ? value : (value ? [value] : [])

const lineageKeys = (entry) => [
  ...values(entry.feature_keys),
  ...values(entry.lineage_keys),
  entry.source_feature,
  ...values(entry.lineage).flatMap((item) => typeof item === 'string' ? [item] : values(item?.feature_keys)),
].filter(Boolean)

const includesAny = (actual, expected) => actual.some((value) => expected.has(value))

const matchesFacets = (entry, requested = {}) => Object.entries(requested).every(([field, wanted]) => {
  const actual = new Set(entry.facets?.[field] || [])
  return values(wanted).every((value) => actual.has(value))
})

const eligibilityReason = (entry, options) => {
  const featureKeys = new Set([options.featureId].filter(Boolean))
  const excludedKeys = new Set(options.excludeFeatureKeys || [])
  const entryKeys = lineageKeys(entry)
  if (options.productionOnly && !productionStatuses.has(entry.status)) return 'status_ineligible'
  if (!options.includeDeprecated && entry.status === 'deprecated') return 'status_ineligible'
  if (options.asOf && entry.available_at && Date.parse(entry.available_at) > Date.parse(options.asOf)) return 'available_after_cutoff'
  if (options.sourceSnapshotId && entry.source_snapshot_id !== options.sourceSnapshotId) return 'source_snapshot_mismatch'
  if (options.knowledgeSnapshotId && entry.knowledge_snapshot_id !== options.knowledgeSnapshotId) return 'knowledge_snapshot_mismatch'
  if (options.featureId && includesAny(entryKeys, featureKeys)) return 'same_feature_lineage'
  if (excludedKeys.size && includesAny(entryKeys, excludedKeys)) return 'excluded_key_lineage'
  if (!matchesFacets(entry, options.facets)) return 'facet_mismatch'
  if (options.type && entry.type !== options.type) return 'type_mismatch'
  if (options.excludeType && entry.type === options.excludeType) return 'excluded_type'
  return null
}

export function partitionCatalogEntries(entries, options = {}) {
  return (entries || []).reduce((result, entry) => {
    const reason = eligibilityReason(entry, options)
    return reason
      ? { ...result, rejected: [...result.rejected, { entry, reason }] }
      : { ...result, eligible: [...result.eligible, entry] }
  }, { eligible: [], rejected: [] })
}
