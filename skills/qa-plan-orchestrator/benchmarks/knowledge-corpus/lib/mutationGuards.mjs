export const MUTATION_GUARDS = Object.freeze({
  status: 'status',
  temporal: 'temporal',
  snapshot: 'snapshot',
  sameFeature: 'same_feature',
  excludedKey: 'excluded_key',
  facets: 'facets',
  projection: 'projection',
  applicability: 'applicability',
  overlap: 'overlap',
})

export const SUPPORTED_MUTATION_GUARDS = Object.freeze(Object.values(MUTATION_GUARDS))

export const supportsMutationGuard = guard => SUPPORTED_MUTATION_GUARDS.includes(guard)
