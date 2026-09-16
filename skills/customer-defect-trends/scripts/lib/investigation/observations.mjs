const ISSUE_ID = /^[A-Z][A-Z0-9]*-[A-Z0-9]+$/
const validId = (value) => typeof value === 'string' && ISSUE_ID.test(value)
const uniqueIds = (value) => (Array.isArray(value) ? [...new Set(value.filter(validId))].toSorted() : [])
const hasMalformedIds = (value) => Array.isArray(value) && value.some((id) => !validId(id))

const emptyIds = () => ({
  contributorIds: [], unknownIds: [], populationIds: [],
  supportedCount: 0, unknownCount: 0, knownOrigin: null, reviewed: null,
  scope: null, limitations: [], nextCheck: null,
  supportingEvidence: [], contradictingEvidence: [],
})

const noInput = () => ({
  ...emptyIds(), status: 'no-input', reason: 'source-observations-absent', total: 0,
})

const unavailable = (reason, fields = {}) => ({
  ...emptyIds(), status: 'unavailable', reason, total: 0, ...fields,
})

function contributorIdsOf(input) {
  if (Array.isArray(input.contributorIds)) return uniqueIds(input.contributorIds)
  return uniqueIds(input.contributors)
}

function populationIdsOf(input) {
  if (Array.isArray(input.populationIds)) return uniqueIds(input.populationIds)
  const nested = input.scope != null && typeof input.scope === 'object' ? input.scope.populationIds : null
  return uniqueIds(nested)
}

function populationDeclared(input) {
  return Array.isArray(input.populationIds)
    || Array.isArray(input.scope?.populationIds)
}

function evidenceOf(input, name) {
  return Array.isArray(input[name]) ? [...input[name]] : []
}

function membershipError({ input, contributorIds, unknownIds, populationIds }) {
  const rawContributors = Array.isArray(input.contributorIds) ? input.contributorIds : input.contributors
  const rawPopulation = Array.isArray(input.populationIds) ? input.populationIds : input.scope?.populationIds
  if ([rawContributors, input.unknownIds, rawPopulation].some(hasMalformedIds)) return 'malformed-ids'
  if (!populationDeclared(input)) return 'scope-unverifiable'
  const unknownSet = new Set(unknownIds)
  if (contributorIds.some((id) => unknownSet.has(id))) return 'overlapping-ids'
  const population = new Set(populationIds)
  const outside = [...contributorIds, ...unknownIds].some((id) => !population.has(id))
  return outside ? 'incompatible-scope' : null
}

function observationFields(input, contributorIds, unknownIds, populationIds) {
  return {
    contributorIds,
    unknownIds,
    populationIds,
    knownOrigin: input.knownOrigin ?? null,
    reviewed: input.reviewed ?? null,
    scope: input.scope != null && typeof input.scope === 'object' ? { ...input.scope } : (input.scope ?? null),
    context: input.context ?? null,
    limitations: [...(input.limitations ?? [])],
    nextCheck: input.nextCheck ?? null,
    ...(Array.isArray(input.sourceDigests) ? { sourceDigests: evidenceOf(input, 'sourceDigests') } : {}),
    supportingEvidence: evidenceOf(input, 'supportingEvidence'),
    contradictingEvidence: evidenceOf(input, 'contradictingEvidence'),
  }
}

export function buildSourceObservation(input) {
  if (input == null) return noInput()
  const populationIds = populationIdsOf(input)
  const contributorIds = contributorIdsOf(input)
  const unknownIds = uniqueIds(input.unknownIds)
  const fields = observationFields(input, contributorIds, unknownIds, populationIds)
  const invalid = membershipError({ input, ...fields })
  if (invalid) return unavailable(invalid, fields)
  if (input.total != null && input.total !== populationIds.length) {
    return unavailable('inconsistent-total', { ...fields, total: input.total })
  }
  return {
    status: contributorIds.length === 0 ? 'no-supported-finding' : 'supported-observation',
    reason: contributorIds.length === 0 ? 'no-supported-source-observation' : null,
    supportedCount: contributorIds.length,
    unknownCount: unknownIds.length,
    total: input.total ?? (populationIds.length > 0 ? populationIds.length : contributorIds.length + unknownIds.length),
    ...fields,
  }
}
