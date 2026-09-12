const ids = (value) => Array.isArray(value) ? [...new Set(value)].sort() : []

export function buildSourceObservation(input) {
  if (input == null) return {
    status: 'no-input', reason: 'source-observations-absent', supportedCount: 0, unknownCount: 0,
    contributorIds: [], unknownIds: [], scope: null, limitations: [], nextCheck: null,
  }
  const contributorIds = ids(input.contributors)
  const unknownIds = ids(input.unknownIds)
  return {
    status: contributorIds.length === 0 ? 'no-supported-finding' : 'supported-observation',
    reason: contributorIds.length === 0 ? 'no-supported-source-observation' : null,
    supportedCount: contributorIds.length,
    unknownCount: unknownIds.length,
    total: input.total ?? contributorIds.length + unknownIds.length,
    contributorIds,
    unknownIds,
    scope: input.scope ?? null,
    limitations: [...(input.limitations ?? [])],
    nextCheck: input.nextCheck ?? null,
  }
}
