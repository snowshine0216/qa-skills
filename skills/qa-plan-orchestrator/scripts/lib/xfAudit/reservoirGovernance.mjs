export const buildReservoirRetrievalContext = ({ featureContextBundle, featureId, state }) => ({
  featureKeywordBag: featureContextBundle.feature_keyword_bag,
  featureId,
  asOf: state.task?.knowledge_as_of ?? featureContextBundle.as_of,
  sourceSnapshotId: state.task?.source_snapshot_id ?? featureContextBundle.source_snapshot_id,
  knowledgeSnapshotId: state.task?.knowledge_snapshot_id ?? featureContextBundle.knowledge_snapshot_id,
  excludeFeatureKeys: state.task?.excluded_knowledge_keys ?? [],
})

export const excludeSameFeatureLineage = (projection, featureId) => ({
  ...projection,
  entries: projection.entries.filter(entry => entry.source_feature !== featureId),
})
