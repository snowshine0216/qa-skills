const freezeValue = (value) => {
  if (Array.isArray(value)) return Object.freeze(value.map((item) => freezeValue(item)))
  if (value && typeof value === 'object') {
    return Object.freeze(Object.fromEntries(
      Object.entries(value).map(([key, child]) => [key, freezeValue(child)]),
    ))
  }
  return value
}

export const freeze = freezeValue

export const SNAPSHOT_ID = 'snap-prevention-eval-1'
export const ADOPTION_START = '2026-01-01T00:00:00.000Z'
export const CHECKPOINT = '2026-01-15T00:00:00.000Z'
export const DAY_30 = '2026-01-31T00:00:00.000Z'
export const DAY_90 = '2026-04-01T00:00:00.000Z'
export const OBSERVATION_HORIZON = 60

export function evaluationSpec(overrides = {}) {
  return freeze({
    eligibleScope: { artifacts: ['lib-a'] },
    adoptionStart: ADOPTION_START,
    exposureUnit: 'change',
    recurrenceDefinition: { familyId: 'fam-1', mechanismId: 'mech-1' },
    observationHorizon: OBSERVATION_HORIZON,
    checkpoint: CHECKPOINT,
    inspectedOutcomes: false,
    ...overrides,
  })
}

export function occurrence(overrides = {}) {
  return freeze({
    id: 'occ-later-1',
    familyId: 'fam-1',
    mechanismId: 'mech-1',
    occurredAt: DAY_90,
    independentlyObserved: true,
    historicalReuse: false,
    ...overrides,
  })
}

export function verifiedAdoption(overrides = {}) {
  return freeze({
    verification: { status: 'verified', kind: 'detection-replay' },
    adoption: {
      status: 'computed',
      metricId: 'control-adoption',
      denominator: { ids: ['a1', 'a2', 'a3', 'a4', 'a5'], count: 5 },
      numerator: { ids: ['a1', 'a2'], count: 2 },
      value: 0.4,
    },
    exposure: { quantity: 20, unit: 'change' },
    asOf: DAY_90,
    ...overrides,
  })
}
