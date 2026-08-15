const IDENTITY_KEYS = Object.freeze(['campaign', 'case_id', 'lane'])
const RESERVED_DELIMITER = '--'

export const samePlanQualityIdentity = (left, right) => [
  ...IDENTITY_KEYS,
  'trial',
  'attempt',
].every(key => left?.[key] === right?.[key])

export const planQualityAttemptKey = identity =>
  `${identity.case_id}/${identity.lane}/${identity.trial}/${identity.attempt}`

const assertDashboardIdentity = identity => {
  if (IDENTITY_KEYS.some(key => String(identity?.[key] ?? '').includes(RESERVED_DELIMITER))) {
    throw new Error(`plan-quality identity contains reserved delimiter ${RESERVED_DELIMITER}`)
  }
}

export const planQualityDashboardKey = identity => {
  assertDashboardIdentity(identity)
  return [
    `pq-${identity.campaign}`,
    identity.case_id,
    identity.lane,
    `t${identity.trial}`,
    `a${identity.attempt}`,
  ].join(RESERVED_DELIMITER)
}

export const planQualityDiagnosticKey = identity => {
  try { return planQualityDashboardKey(identity) } catch {
    return `plan-quality trial ${JSON.stringify(identity)}`
  }
}
