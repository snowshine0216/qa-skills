import { readFileSync } from 'node:fs'
import { readTrendsCustomerDefects, readTrendsCustomersByKeys } from './cqtCohortRead.mjs'
import { buildReleaseCohort, releaseCohortId } from './releaseCohort.mjs'
export {
  fetchReleaseFeatures,
  fetchReleaseTestDefects,
} from './releaseCohortAcquisition.mjs'
import {
  fetchReleaseFeaturesWithReceipt,
  fetchReleaseTestDefectsWithReceipt,
} from './releaseCohortAcquisition.mjs'

export function loadReleaseCohortConfig(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}


function defectKeysByParent(testDefects) {
  return (testDefects ?? []).reduce((acc, row) => {
    if (!row?.parentKey || !row.key) return acc
    return { ...acc, [row.parentKey]: [...(acc[row.parentKey] ?? []), row.key] }
  }, {})
}

const reportBuildOf = (row) => (
  typeof row?.reportBuild === 'string' && row.reportBuild !== '' ? row.reportBuild : null
)

const sourceState = (source, reportBuild) => {
  if (source == null || reportBuild == null) return 'unknown'
  if (source.release == null) return 'source-release-unknown'
  if (source.release < reportBuild) return 'earlier-release'
  if (source.release > reportBuild) return 'later-label'
  return 'same-release'
}

const sourceByCustomerKey = (lineage) => new Map(
  (Array.isArray(lineage) ? lineage : [])
    .filter((row) => typeof row?.key === 'string' && row.key !== '')
    .map((row) => [row.key, row.source ?? null]),
)

function customerSources(customerDefects, lineage) {
  const sources = sourceByCustomerKey(lineage)
  return (Array.isArray(customerDefects) ? customerDefects : [])
    .filter((row) => typeof row?.key === 'string' && row.key !== '')
    .map((row) => {
      const reportBuild = reportBuildOf(row)
      const source = sources.get(row.key) ?? null
      return {
        key: row.key,
        reportBuild,
        reportBuildState: reportBuild == null ? 'unknown' : 'known',
        source: source == null ? null : { ...source },
        state: sourceState(source, reportBuild),
      }
    })
}

const lineageKeys = (lineage) => (Array.isArray(lineage) ? lineage : [])
  .map((row) => row?.key)
  .filter((key) => typeof key === 'string' && key !== '')

const mergeCustomers = (reportBuildCustomers, lineageCustomers) => {
  const byKey = new Map((reportBuildCustomers ?? []).map((row) => [row.key, row]))
  for (const row of lineageCustomers ?? []) byKey.set(row.key, row)
  return [...byKey.values()].toSorted((left, right) => left.key.localeCompare(right.key))
}

function censusOutcomes({
  release, features, testDefects, customerDefects, introductions, lineage, input,
}) {
  if (Array.isArray(input?.census?.changes)) {
    return Object.fromEntries(input.census.changes.map((row) => [row.changeId, row.outcome]))
  }
  if (!Array.isArray(introductions) || introductions.length === 0) {
    if (!Array.isArray(lineage) || lineage.length === 0) return {}
  }
  return Object.fromEntries(
    buildReleaseCohort({
      features,
      testDefects,
      customerDefects,
      release,
      introductions,
      lineage: lineage ?? [],
    }).census.changes.map((row) => [row.changeId, row.outcome]),
  )
}

export function releaseCohortSidecar({
  release, features, testDefects, customerDefects, attributionCustomerDefects, introductions, lineage, input,
} = {}) {
  const grouped = defectKeysByParent(testDefects)
  const outcomes = censusOutcomes({
    release, features, testDefects, customerDefects, introductions, lineage, input,
  })
  return {
    release,
    cohortId: releaseCohortId(release),
    features: (features ?? []).map((feature) => ({
      key: feature.key,
      summary: feature.summary ?? '',
      release,
      defectKeys: grouped[feature.key] ?? [],
      outcome: outcomes[feature.key] ?? 'unresolved',
    })),
    customerSources: customerSources(attributionCustomerDefects ?? customerDefects, lineage),
  }
}

export async function buildReleaseCohortFromSources({
  adapter,
  config,
  release,
  jiraConfig,
  recordsDir,
  snapshotId,
  introductions,
  lineage,
} = {}) {
  const featureResult = await fetchReleaseFeaturesWithReceipt({ adapter, config, release, jiraConfig })
  const features = featureResult.rows
  const defectResult = await fetchReleaseTestDefectsWithReceipt({
    adapter,
    featureKeys: features.map((row) => row.featureKey),
    jiraConfig,
  })
  const testDefects = defectResult.rows
  const customerDefects = await readTrendsCustomerDefects(recordsDir, release)
  const attributionCustomerDefects = mergeCustomers(
    customerDefects,
    await readTrendsCustomersByKeys(recordsDir, lineageKeys(lineage)),
  )
  return {
    features,
    testDefects,
    customerDefects,
    acquisition: { receipts: [featureResult.receipt, defectResult.receipt] },
    attributionCustomerDefects,
    lineage: [...(lineage ?? [])],
    input: buildReleaseCohort({
      features,
      testDefects,
      customerDefects,
      attributionCustomerDefects,
      release,
      snapshotId,
      introductions: introductions ?? [],
      lineage: lineage ?? [],
    }),
  }
}
