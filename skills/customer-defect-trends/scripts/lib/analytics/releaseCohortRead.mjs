import { readFileSync } from 'node:fs'
import { readTrendsCustomerDefects } from './cqtCohortRead.mjs'
import { buildReleaseCohort, releaseCohortId } from './releaseCohort.mjs'
import { featureJql } from './releaseJql.mjs'

export function loadReleaseCohortConfig(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

function mapFeatureIssue(issue) {
  return {
    featureKey: issue.key,
    key: issue.key,
    summary: issue.fields?.summary ?? '',
  }
}

export async function fetchReleaseFeatures({ adapter, config, release, jiraConfig } = {}) {
  const result = await adapter.searchJqlPages(jiraConfig, {
    jql: featureJql(release, config),
    fields: ['summary', 'issuetype', 'status'],
    maxResults: 100,
  })
  return (result?.issues ?? []).map(mapFeatureIssue)
}

function defectSearchJql(featureKeys) {
  return `parent in (${featureKeys.join(', ')}) AND type = Defect`
}

function mapDefectIssue(issue) {
  const parentKey = issue.fields?.parent?.key
  return {
    key: issue.key,
    ...(typeof parentKey === 'string' && parentKey !== '' ? { parentKey } : {}),
  }
}

export async function fetchReleaseTestDefects({ adapter, featureKeys, jiraConfig } = {}) {
  const keys = (Array.isArray(featureKeys) ? featureKeys : []).filter(Boolean)
  if (keys.length === 0) return []
  const result = await adapter.searchJqlPages(jiraConfig, {
    jql: defectSearchJql(keys),
    fields: ['issuetype', 'parent'],
    maxResults: 100,
  })
  return (result?.issues ?? []).map(mapDefectIssue)
}

function defectKeysByParent(testDefects) {
  return (testDefects ?? []).reduce((acc, row) => {
    if (!row?.parentKey || !row.key) return acc
    return { ...acc, [row.parentKey]: [...(acc[row.parentKey] ?? []), row.key] }
  }, {})
}

function censusOutcomes({
  release, features, testDefects, customerDefects, introductions, input,
}) {
  if (Array.isArray(input?.census?.changes)) {
    return Object.fromEntries(input.census.changes.map((row) => [row.changeId, row.outcome]))
  }
  if (!Array.isArray(introductions) || introductions.length === 0) return {}
  return Object.fromEntries(
    buildReleaseCohort({
      features,
      testDefects,
      customerDefects,
      release,
      introductions,
    }).census.changes.map((row) => [row.changeId, row.outcome]),
  )
}

export function releaseCohortSidecar({
  release, features, testDefects, customerDefects, introductions, input,
} = {}) {
  const grouped = defectKeysByParent(testDefects)
  const outcomes = censusOutcomes({
    release, features, testDefects, customerDefects, introductions, input,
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
} = {}) {
  const features = await fetchReleaseFeatures({ adapter, config, release, jiraConfig })
  const testDefects = await fetchReleaseTestDefects({
    adapter,
    featureKeys: features.map((row) => row.featureKey),
    jiraConfig,
  })
  const customerDefects = await readTrendsCustomerDefects(recordsDir, release)
  return {
    features,
    testDefects,
    customerDefects,
    input: buildReleaseCohort({
      features,
      testDefects,
      customerDefects,
      release,
      snapshotId,
      introductions: introductions ?? [],
    }),
  }
}
