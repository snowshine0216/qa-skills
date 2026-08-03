export const buildReservoirRetrievalContext = ({ featureContextBundle, featureId, state }) => ({
  featureKeywordBag: featureContextBundle.feature_keyword_bag,
  featureId,
  asOf: state.task?.knowledge_as_of ?? featureContextBundle.as_of,
})

export const excludeSameFeatureLineage = (projection, featureId) => ({
  ...projection,
  entries: projection.entries.filter(entry => entry.source_feature !== featureId),
})
