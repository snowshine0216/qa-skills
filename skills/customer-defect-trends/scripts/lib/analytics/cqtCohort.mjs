import { digestOf } from '../delivery/digest.mjs'
import { SCHEMA_VERSION } from '../delivery/schema.mjs'

export const CQT_DEFAULT_DELIVERED_AT = '2025-12-01T00:00:00.000Z'
export const CQT_DEFAULT_AS_OF = '2026-09-10T00:00:00.000Z'
export const CQT_DEFAULT_WINDOW_DAYS = 90
export const CQT_DEFAULT_CUTOFF_AT = '2025-12-31T00:00:00.000Z'

const uniqueSorted = (values) => [...new Set(values.filter(Boolean))].sort()

const field = (row, name) => (typeof row?.[name] === 'string' && row[name] !== '' ? row[name] : null)

function censusChange(feature, deliveredAt) {
  const featureKey = field(feature, 'featureKey')
  return {
    changeId: featureKey,
    featureKey,
    category: 'feature',
    deliveredAt: field(feature, 'deliveredAt') ?? deliveredAt,
    surfaces: [],
    outcome: 'unresolved',
    knownCustomerEscape: 'unresolved',
    role: 'unknown',
  }
}

function testFinding(row) {
  return {
    id: field(row, 'key'),
    channel: 'test',
    confirmed: true,
    aliases: [],
    beforeRelease: true,
    linkedChangeIds: [],
  }
}

function customerFinding(row) {
  const firstDetectedAt = field(row, 'firstDetectedAt')
  return {
    id: field(row, 'key'),
    channel: 'customer',
    confirmed: true,
    aliases: [],
    linkedChangeIds: [],
    ...(firstDetectedAt ? { firstDetectedAt } : {}),
  }
}

function censusMembership(nAll) {
  return {
    nAll,
    nWithoutFeatureTicket: 0,
    nEscape: 0,
    nNoKnownEscape: 0,
    nUnresolved: nAll,
    nImmature: 0,
    nExcludedCarriedForward: 0,
  }
}

function defaultDigests({ features, testDefects, customerDefects }) {
  return {
    features: digestOf(uniqueSorted((features ?? []).map((row) => field(row, 'featureKey')))),
    testDefects: digestOf(uniqueSorted((testDefects ?? []).map((row) => field(row, 'key')))),
    customerDefects: digestOf(uniqueSorted((customerDefects ?? []).map((row) => field(row, 'key')))),
  }
}

function buildCensus({ features, deliveredAt, asOf, windowDays, snapshotId, cohortId, sourceDigests }) {
  const changes = (Array.isArray(features) ? features : [])
    .map((row) => censusChange(row, deliveredAt))
    .filter((row) => row.changeId != null)
  return {
    schemaVersion: SCHEMA_VERSION,
    snapshotId: snapshotId ?? null,
    status: 'certified',
    reason: null,
    cohortId: cohortId ?? null,
    sourceDigests: { ...sourceDigests },
    window: { days: windowDays, asOf, mature: true },
    changes,
    exclusions: [],
    membership: censusMembership(changes.length),
  }
}

function buildFindings(testDefects, customerDefects) {
  const tests = (Array.isArray(testDefects) ? testDefects : [])
    .map(testFinding)
    .filter((row) => row.id != null)
  const customers = (Array.isArray(customerDefects) ? customerDefects : [])
    .map(customerFinding)
    .filter((row) => row.id != null)
  return [...tests, ...customers]
}

function ratioEligibility(testDefects, customerDefects) {
  const ids = uniqueSorted([
    ...(Array.isArray(testDefects) ? testDefects : []).map((row) => field(row, 'key')),
    ...(Array.isArray(customerDefects) ? customerDefects : []).map((row) => field(row, 'key')),
  ])
  return {
    status: 'unsupported',
    reason: 'missing-confirmed-family-link-and-timing-evidence',
    missingIds: ids,
  }
}

export function buildCqtCohort(input = {}) {
  const asOf = input.asOf ?? CQT_DEFAULT_AS_OF
  const windowDays = input.windowDays ?? CQT_DEFAULT_WINDOW_DAYS
  const cutoffAt = input.cutoffAt ?? CQT_DEFAULT_CUTOFF_AT
  const deliveredAt = input.deliveredAt ?? CQT_DEFAULT_DELIVERED_AT
  const sourceDigests = { ...(input.sourceDigests ?? defaultDigests(input)) }
  return {
    findings: buildFindings(input.testDefects, input.customerDefects),
    ratioEligibility: ratioEligibility(input.testDefects, input.customerDefects),
    census: buildCensus({
      features: input.features,
      deliveredAt,
      asOf,
      windowDays,
      snapshotId: input.snapshotId,
      cohortId: input.cohortId,
      sourceDigests,
    }),
    cutoffAt,
    asOf,
    windowDays,
    sourceDigests,
  }
}
