import { featureJql } from './releaseJql.mjs'

const receipt = (query, pageCount, itemCount, status) => ({
  source: 'jira-release-search', query, pageCount, itemCount, status,
})

const issueRows = (result, label) => {
  if (!Array.isArray(result?.issues)) throw new Error(`${label} did not return an issues array`)
  if (!Number.isInteger(result.pageCount) || result.pageCount < 1) {
    throw new Error(`release ${label.replace('release ', '').replace(' search', '')} search did not return a valid pageCount`)
  }
  return result.issues
}

async function acquire({ adapter, jiraConfig, body, label, query }) {
  try {
    const result = await adapter.searchJqlPages(jiraConfig, body)
    const issues = issueRows(result, label)
    return { issues, receipt: receipt(query, result.pageCount, issues.length, 'complete') }
  } catch (error) {
    throw Object.assign(new Error(`release ${query} acquisition failed: ${error.message}`), {
      acquisitionReceipt: receipt(query, 0, 0, 'failed'), cause: error,
    })
  }
}

const mapFeature = (issue) => ({ featureKey: issue.key, key: issue.key, summary: issue.fields?.summary ?? '' })
const mapDefect = (issue) => ({
  key: issue.key,
  ...(typeof issue.fields?.parent?.key === 'string' && issue.fields.parent.key !== '' ? { parentKey: issue.fields.parent.key } : {}),
})
const defectJql = (keys) => `parent in (${keys.join(', ')}) AND type = Defect`
const keysOf = (keys) => (Array.isArray(keys) ? keys : []).filter(Boolean)

export async function fetchReleaseFeaturesWithReceipt({ adapter, config, release, jiraConfig } = {}) {
  const result = await acquire({ adapter, jiraConfig, label: 'release feature search', query: 'feature', body: {
    jql: featureJql(release, config), fields: ['summary', 'issuetype', 'status'], maxResults: 100,
  } })
  return { rows: result.issues.map(mapFeature), receipt: result.receipt }
}

export async function fetchReleaseFeatures(args = {}) {
  return (await fetchReleaseFeaturesWithReceipt(args)).rows
}

export async function fetchReleaseTestDefectsWithReceipt({ adapter, featureKeys, jiraConfig } = {}) {
  const keys = keysOf(featureKeys)
  if (keys.length === 0) return { rows: [], receipt: receipt('test-defect', 0, 0, 'complete') }
  const result = await acquire({ adapter, jiraConfig, label: 'release test-defect search', query: 'test-defect', body: {
    jql: defectJql(keys), fields: ['issuetype', 'parent'], maxResults: 100,
  } })
  return { rows: result.issues.map(mapDefect), receipt: result.receipt }
}

export async function fetchReleaseTestDefects(args = {}) {
  return (await fetchReleaseTestDefectsWithReceipt(args)).rows
}
