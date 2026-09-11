import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { adfToText } from '../../../../../lib/jira/adf.mjs'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { churnFeaturesFromSidecar } from '../analytics/churnMajority.mjs'
import { readTrendsCustomerDefects } from '../analytics/cqtCohortRead.mjs'
import { buildReleaseCohort } from '../analytics/releaseCohort.mjs'
import { isReleaseToken } from '../analytics/releaseJql.mjs'
import { listDrafts } from '../overlay/draftSchema.mjs'
import { listRecords } from '../record/persist.mjs'
import { persistRefreshAnalytics } from '../refresh/analyticsWrite.mjs'
import { resolvePublishedRoot } from '../refresh/resolve.mjs'
import { writeManagerProjection } from '../projection/write.mjs'
import { parseBuildNumber } from '../series/buildNumber.mjs'
import { parseAffectedCustomerNames } from '../sanitize/pii.mjs'
import { assertGistClean } from '../sanitize/gist.mjs'
import { listIntroductionDrafts, readIntroductionDraft } from './draftSchema.mjs'
import { INTRODUCTION_SCHEMA_VERSION, validateIntroduction } from './schema.mjs'
import { listIntroductionStamps, writeIntroductionStamp } from './stamps.mjs'

const DEFAULT_SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const AFFECTED_CUSTOMERS_FIELD = 'customfield_10355'
const KEY_PATTERN = /^[A-Z][A-Z0-9]+-[A-Z0-9]+$/

const requireRelease = (release) => {
  if (!isReleaseToken(release)) throw new Error(`invalid release token: ${release}`)
  return release
}

const requireIssueKey = (value, label) => {
  if (typeof value !== 'string' || !KEY_PATTERN.test(value)) {
    throw new Error(`${label} must be a Jira issue key`)
  }
  return value
}

function decisionForFeature(feature) {
  if (feature === 'none') return { decision: 'not-in-cohort', introducedByFeature: null }
  return { decision: 'in-cohort', introducedByFeature: requireIssueKey(feature, 'feature') }
}

function requireCustomerRecord(records, key, release) {
  const record = records.find((row) => row.key === key)
  if (!record || parseBuildNumber(record.reportBuild).calendar !== release) {
    throw new Error(`customer defect not found for ${release}: ${key}`)
  }
  return record
}

function requireFeatureInSidecar(sidecar, feature) {
  if (feature === 'none') return
  const keys = (sidecar?.features ?? []).map((row) => row.key)
  if (!keys.includes(feature)) throw new Error(`feature not in cohort sidecar: ${feature}`)
}

async function resolveGist(outputRoot, key, gist) {
  if (typeof gist === 'string' && gist.length > 0) return gist
  const draft = await readIntroductionDraft(outputRoot, key)
  if (typeof draft?.gist === 'string' && draft.gist.length > 0) return draft.gist
  throw new Error('gist is required')
}

const fieldText = (issue) => {
  const value = issue?.fields?.[AFFECTED_CUSTOMERS_FIELD]
  if (value == null) return ''
  if (typeof value === 'string') return value
  return adfToText(value)
}

async function fetchAffectedCustomers({ key, readAffectedCustomers, jiraAdapter, jiraConfig = {} }) {
  if (readAffectedCustomers) return readAffectedCustomers(key)
  if (jiraAdapter?.getIssue) return fieldText(await jiraAdapter.getIssue(jiraConfig, key))
  if (jiraAdapter?.request) {
    return fieldText(await jiraAdapter.request(jiraConfig, 'GET', `/rest/api/3/issue/${key}`))
  }
  return ''
}

function mapSidecarFeatures(sidecar) {
  return (sidecar.features ?? []).map((row) => ({
    key: row.key,
    featureKey: row.key,
    summary: row.summary ?? '',
  }))
}

function testDefectsFromSidecar(sidecar) {
  return (sidecar.features ?? []).flatMap((row) =>
    (row.defectKeys ?? []).map((key) => ({ key, parentKey: row.key })),
  )
}

function applyCensusOutcomes(sidecar, changes) {
  const outcomes = Object.fromEntries((changes ?? []).map((row) => [row.changeId, row.outcome]))
  return {
    ...sidecar,
    features: (sidecar.features ?? []).map((row) => ({
      key: row.key,
      summary: row.summary,
      release: row.release,
      defectKeys: [...(row.defectKeys ?? [])],
      outcome: outcomes[row.key] ?? 'unresolved',
    })),
  }
}

async function loadSidecars(publishedRoot, release) {
  const sidecar = await readJson(join(publishedRoot, 'cohorts', release, 'features.json'), null)
  if (sidecar == null) throw new Error(`cohort sidecar not found: ${release}`)
  const prs = await readJson(join(publishedRoot, 'cohorts', release, 'prs.json'), null)
  return { sidecar, prs }
}

async function persistAcceptedIntroduction({
  outputRoot, publishedRoot, current, skillDir, release, stamp, sidecar, prs,
}) {
  await writeIntroductionStamp(publishedRoot, stamp)
  const stamps = await listIntroductionStamps(publishedRoot, release)
  const input = buildReleaseCohort({
    features: mapSidecarFeatures(sidecar),
    testDefects: testDefectsFromSidecar(sidecar),
    customerDefects: await readTrendsCustomerDefects(join(publishedRoot, 'records'), release),
    release,
    snapshotId: current?.snapshotId,
    introductions: stamps,
  })
  await persistRefreshAnalytics(publishedRoot, current?.snapshotId ?? null, {
    ...input,
    churnFeatures: churnFeaturesFromSidecar(prs),
  })
  const features = applyCensusOutcomes(sidecar, input.census.changes)
  await writeJsonAtomic(join(publishedRoot, 'cohorts', release, 'features.json'), features)
  await writeManagerProjection(publishedRoot, {
    skillDir,
    drafts: await listDrafts(outputRoot),
    introductionDrafts: await listIntroductionDrafts(outputRoot),
    pointer: current,
  })
  return { stamp, features }
}

export async function acceptIntroduction({
  outputRoot,
  release,
  key,
  feature,
  gist,
  now,
  skillDir = DEFAULT_SKILL_DIR,
  jiraAdapter,
  readAffectedCustomers,
  jiraConfig,
} = {}) {
  void now
  const { publishedRoot, current } = await resolvePublishedRoot(outputRoot)
  const token = requireRelease(release)
  const issueKey = requireIssueKey(key, 'key')
  const { sidecar, prs } = await loadSidecars(publishedRoot, token)
  requireFeatureInSidecar(sidecar, feature)
  requireCustomerRecord(await listRecords(publishedRoot), issueKey, token)
  const resolvedGist = await resolveGist(outputRoot, issueKey, gist)
  const plaintext = await fetchAffectedCustomers({
    key: issueKey, readAffectedCustomers, jiraAdapter, jiraConfig,
  })
  assertGistClean(resolvedGist, parseAffectedCustomerNames(plaintext))
  const { decision, introducedByFeature } = decisionForFeature(feature)
  return persistAcceptedIntroduction({
    outputRoot,
    publishedRoot,
    current,
    skillDir,
    release: token,
    stamp: validateIntroduction({
      schemaVersion: INTRODUCTION_SCHEMA_VERSION,
      key: issueKey,
      release: token,
      introducedByFeature,
      decision,
      gist: resolvedGist,
    }),
    sidecar,
    prs,
  })
}
