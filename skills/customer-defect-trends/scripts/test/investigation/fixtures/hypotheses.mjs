export const COHORT_ID = 'cohort-90d'

export const WINDOW = Object.freeze({
  days: 90,
  asOf: '2026-06-01T00:00:00.000Z',
})

export const COVARIATES = Object.freeze(['change-size', 'surface'])

export const REQUIRED_SOURCES = Object.freeze({
  'missing-contract-validation': Object.freeze([
    'contract-inventory',
    'contract-validation-coverage',
    'mature-outcomes',
  ]),
  'late-change-without-revalidation': Object.freeze([
    'artifact-diff',
    'revalidation-matrix',
    'mature-outcomes',
  ]),
  'insufficient-upgrade-path-validation': Object.freeze([
    'upgrade-inventory',
    'upgrade-execution',
    'mature-outcomes',
  ]),
  'incomplete-cross-layer-repair-validation': Object.freeze([
    'repair-history',
    'cross-layer-checks',
    'mature-outcomes',
  ]),
})

export function freezeSources(sources) {
  if (Array.isArray(sources)) return Object.freeze([...sources])
  return Object.freeze(Object.fromEntries(
    Object.entries(sources ?? {}).map(([id, value]) => [
      id,
      value && typeof value === 'object' ? Object.freeze({ ...value }) : value,
    ]),
  ))
}

export function presentSourceMap(ids) {
  return freezeSources(Object.fromEntries(
    ids.map((id) => [id, { present: true }]),
  ))
}
