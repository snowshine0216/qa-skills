import { digestOf } from '../delivery/digest.mjs'
import { SCHEMA_VERSION } from '../delivery/schema.mjs'
import { labelOutcome } from '../delivery/census.mjs'
import { introductionLabels } from './introductionDefects.mjs'
import { isReleaseToken } from './releaseJql.mjs'

export const RELEASE_DEFAULT_AS_OF = '2026-09-10T00:00:00.000Z'
export const RELEASE_DEFAULT_WINDOW_DAYS = 90

const uniqueSorted = (values) => [...new Set(values.filter(Boolean))].sort()

const field = (row, name) => (typeof row?.[name] === 'string' && row[name] !== '' ? row[name] : null)

function requireReleaseToken(value) {
  if (!isReleaseToken(value)) {
    throw new Error(`invalid release token: ${value}`)
  }
  return value
}

function pad2(value) {
  return String(value).padStart(2, '0')
}

function releaseYearMonth(release) {
  const [yy, mm] = requireReleaseToken(release).split('.')
  return { year: 2000 + Number(yy), month: Number(mm) }
}

export function releaseMonthStart(release) {
  const { year, month } = releaseYearMonth(release)
  return `${year}-${pad2(month)}-01T00:00:00.000Z`
}

export function releaseMonthEnd(release) {
  const { year, month } = releaseYearMonth(release)
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return `${year}-${pad2(month)}-${pad2(lastDay)}T00:00:00.000Z`
}

export function releaseCohortId(release) {
  return `jira-release-${requireReleaseToken(release)}`
}

function featureKeyOf(feature) {
  return field(feature, 'featureKey') ?? field(feature, 'key')
}

function censusChange(feature, deliveredAt, context) {
  const featureKey = featureKeyOf(feature)
  const { outcome, knownCustomerEscape } = labelOutcome({
    changeId: featureKey,
    defects: context.defects,
    outcomeSources: context.outcomeSources,
    window: context.window,
  })
  return {
    changeId: featureKey,
    featureKey,
    category: 'feature',
    deliveredAt: field(feature, 'deliveredAt') ?? deliveredAt,
    surfaces: [],
    outcome,
    knownCustomerEscape,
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

function customerFinding(row, linkedChangeIds) {
  const firstDetectedAt = field(row, 'firstDetectedAt')
  return {
    id: field(row, 'key'),
    channel: 'customer',
    confirmed: true,
    aliases: [],
    linkedChangeIds: [...(linkedChangeIds ?? [])],
    ...(firstDetectedAt ? { firstDetectedAt } : {}),
  }
}

function censusMembership(changes) {
  const count = (outcome) => changes.filter((row) => row.outcome === outcome).length
  return {
    nAll: changes.length,
    nWithoutFeatureTicket: 0,
    nEscape: count('escape'),
    nNoKnownEscape: count('no-known-escape'),
    nUnresolved: count('unresolved'),
    nImmature: count('immature'),
    nExcludedCarriedForward: 0,
  }
}

function defaultDigests({ features, testDefects, customerDefects, attributionCustomerDefects }) {
  return {
    features: digestOf(uniqueSorted((features ?? []).map(featureKeyOf))),
    testDefects: digestOf(uniqueSorted((testDefects ?? []).map((row) => field(row, 'key')))),
    customerDefects: digestOf(uniqueSorted((customerDefects ?? []).map((row) => field(row, 'key')))),
    attributionCustomerDefects: digestOf(uniqueSorted((attributionCustomerDefects ?? customerDefects ?? [])
      .map((row) => field(row, 'key')))),
  }
}

function buildCensus({ features, deliveredAt, window, snapshotId, cohortId, sourceDigests, defects, outcomeSources }) {
  const changes = (Array.isArray(features) ? features : [])
    .map((row) => censusChange(row, deliveredAt, { defects, outcomeSources, window }))
    .filter((row) => row.changeId != null)
  return {
    schemaVersion: SCHEMA_VERSION,
    snapshotId: snapshotId ?? null,
    status: 'certified',
    reason: null,
    cohortId,
    sourceDigests: { ...sourceDigests },
    window: { ...window },
    changes,
    exclusions: [],
    membership: censusMembership(changes),
  }
}

function buildFindings(testDefects, customerDefects, linkedChangeIdsByKey = {}) {
  const tests = (Array.isArray(testDefects) ? testDefects : [])
    .map(testFinding)
    .filter((row) => row.id != null)
  const customers = (Array.isArray(customerDefects) ? customerDefects : [])
    .map((row) => customerFinding(row, linkedChangeIdsByKey[field(row, 'key')] ?? []))
    .filter((row) => row.id != null)
  return [...tests, ...customers]
}

function ratioEligibility(testDefects, customerDefects) {
  const missingIds = uniqueSorted([
    ...(Array.isArray(testDefects) ? testDefects : []).map((row) => field(row, 'key')),
    ...(Array.isArray(customerDefects) ? customerDefects : []).map((row) => field(row, 'key')),
  ])
  return {
    status: 'unsupported',
    reason: 'missing-confirmed-family-link-and-timing-evidence',
    missingIds,
  }
}

export function buildReleaseCohort(input = {}) {
  const release = requireReleaseToken(input.release)
  const asOf = input.asOf ?? RELEASE_DEFAULT_AS_OF
  const windowDays = input.windowDays ?? RELEASE_DEFAULT_WINDOW_DAYS
  const cutoffAt = input.cutoffAt ?? releaseMonthEnd(release)
  const deliveredAt = input.deliveredAt ?? releaseMonthStart(release)
  const sourceDigests = { ...(input.sourceDigests ?? defaultDigests(input)) }
  const window = { days: windowDays, asOf, mature: true }
  const featureKeys = uniqueSorted((Array.isArray(input.features) ? input.features : []).map(featureKeyOf))
  const attributionCustomers = input.attributionCustomerDefects ?? input.customerDefects
  const labels = introductionLabels({
    customerDefects: attributionCustomers,
    introductions: input.introductions ?? [],
    featureKeys,
    lineage: input.lineage ?? [],
  })
  return {
    findings: buildFindings(input.testDefects, input.customerDefects, labels.linkedChangeIdsByKey),
    ratioEligibility: ratioEligibility(input.testDefects, input.customerDefects),
    census: buildCensus({
      features: input.features,
      deliveredAt,
      window,
      snapshotId: input.snapshotId,
      cohortId: releaseCohortId(release),
      sourceDigests,
      defects: labels.defects,
      outcomeSources: labels.outcomeSources,
    }),
    cutoffAt,
    asOf,
    windowDays,
    sourceDigests,
  }
}
