import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { adfToText } from '../../../../../lib/jira/adf.mjs'
import { readJson } from '../../../../../lib/json-io.mjs'
import { analyticsDir } from '../analytics/paths.mjs'
import { isReleaseToken } from '../analytics/releaseJql.mjs'
import { managerProjectionPath } from '../projection/write.mjs'
import { listRecords } from '../record/persist.mjs'
import { withRefreshLock } from '../refresh/lock.mjs'
import { resolvePublishedRoot } from '../refresh/resolve.mjs'
import { parseBuildNumber } from '../series/buildNumber.mjs'
import { parseAffectedCustomerNames } from '../sanitize/pii.mjs'
import { assertGistClean } from '../sanitize/gist.mjs'
import { readIntroductionDraft } from './draftSchema.mjs'
import { lineageHistoryPath, lineagePath } from './lineage.mjs'
import { persistAcceptedIntroduction } from './persist.mjs'
import { withRollback } from './rollback.mjs'
import { INTRODUCTION_SCHEMA_VERSION, introductionStampPath, validateIntroduction } from './schema.mjs'
import { resolveIntroductionSource } from './source.mjs'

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

function resolveGist(gist, draft) {
  if (typeof gist === 'string' && gist.length > 0) return gist
  if (typeof draft?.gist === 'string' && draft.gist.length > 0) return draft.gist
  throw new Error('gist is required')
}

function acceptedStamp({
  issueKey, token, feature, gist, draft, sourceKind, sourceId, sourceRelease,
}) {
  const { decision, introducedByFeature } = decisionForFeature(feature)
  return validateIntroduction({
    schemaVersion: INTRODUCTION_SCHEMA_VERSION,
    key: issueKey,
    release: token,
    introducedByFeature,
    decision,
    gist,
    source: resolveIntroductionSource({
      feature, release: token, sourceKind, sourceId, sourceRelease, draftSource: draft?.source,
    }),
  })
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

async function loadSidecars(publishedRoot, release) {
  const sidecar = await readJson(join(publishedRoot, 'cohorts', release, 'features.json'), null)
  if (sidecar == null) throw new Error(`cohort sidecar not found: ${release}`)
  const prs = await readJson(join(publishedRoot, 'cohorts', release, 'prs.json'), null)
  return { sidecar, prs }
}

const acceptancePaths = ({ outputRoot, publishedRoot, release, key, sourceRelease }) => [
  introductionStampPath(publishedRoot, release, key),
  lineagePath(outputRoot, key),
  lineageHistoryPath(outputRoot, key),
  ...[release, sourceRelease].filter(Boolean).filter((value, index, values) => values.indexOf(value) === index)
    .map((value) => join(publishedRoot, 'cohorts', value, 'features.json')),
  analyticsDir(publishedRoot),
  join(publishedRoot, 'delivery'),
  managerProjectionPath(publishedRoot),
  ...[release, sourceRelease].filter(Boolean).filter((value, index, values) => values.indexOf(value) === index)
    .map((value) => join(publishedRoot, 'cohorts', value, 'bundles')),
]

export async function acceptIntroduction({
  outputRoot, release, key, feature, gist, sourceKind, sourceId, sourceRelease, now,
  skillDir = DEFAULT_SKILL_DIR, jiraAdapter, readAffectedCustomers, jiraConfig, verify,
} = {}) {
  return withRefreshLock(outputRoot, async () => {
    const { publishedRoot, current } = await resolvePublishedRoot(outputRoot)
    const token = requireRelease(release)
    const issueKey = requireIssueKey(key, 'key')
    const { sidecar, prs } = await loadSidecars(publishedRoot, token)
    requireFeatureInSidecar(sidecar, feature)
    const customer = requireCustomerRecord(await listRecords(publishedRoot), issueKey, token)
    const draft = await readIntroductionDraft(outputRoot, issueKey)
    const resolvedGist = resolveGist(gist, draft)
    const plaintext = await fetchAffectedCustomers({
      key: issueKey, readAffectedCustomers, jiraAdapter, jiraConfig,
    })
    assertGistClean(resolvedGist, parseAffectedCustomerNames(plaintext))
    const stamp = acceptedStamp({
      issueKey, token, feature, gist: resolvedGist, draft, sourceKind, sourceId, sourceRelease,
    })
    return withRollback(
      acceptancePaths({
        outputRoot, publishedRoot, release: token, key: issueKey, sourceRelease: stamp.source?.release,
      }),
      () => persistAcceptedIntroduction({
        outputRoot, publishedRoot, current, skillDir, release: token, sidecar, prs, stamp, verify,
        lineageMetadata: {
          reportBuild: customer.reportBuild,
          decision: 'accepted',
          evidenceRefs: [],
          reviewer: null,
          provenance: null,
          availableAt: null,
          retrievedAt: null,
          acceptedAt: now ?? null,
        },
      }),
    )
  })
}
