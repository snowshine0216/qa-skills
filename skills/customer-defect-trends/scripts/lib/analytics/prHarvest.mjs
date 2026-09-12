import { harvestComments, searchGithub } from './prAcquisition.mjs'
import {
  discoverFeaturePrs,
  extractPrsFromComments,
  releasePrsSidecar,
  uniquePrs,
} from './prDiscovery.mjs'

const DEFAULT_OWNERS = Object.freeze(['mstr-kiai'])

const featureKeyOf = (feature) => feature?.key ?? feature?.featureKey ?? ''

const ownersOf = (config) => {
  const owners = config?.githubOwners
  return Array.isArray(owners) && owners.length > 0 ? [...owners] : [...DEFAULT_OWNERS]
}

function mapChildIssue(issue) {
  const parentKey = issue.fields?.parent?.key
  return {
    key: issue.key,
    ...(typeof parentKey === 'string' && parentKey !== '' ? { parentKey } : {}),
  }
}

function storyIssuesFromSearch(result) {
  if (!Array.isArray(result?.issues)) {
    throw new Error('release story search did not return an issues array')
  }
  return result.issues
}

export async function fetchReleaseStories({ adapter, featureKeys, jiraConfig } = {}) {
  const result = await fetchReleaseStoriesWithReceipt({ adapter, featureKeys, jiraConfig })
  return result.rows
}

export async function fetchReleaseStoriesWithReceipt({ adapter, featureKeys, jiraConfig } = {}) {
  const keys = (Array.isArray(featureKeys) ? featureKeys : []).filter(Boolean)
  if (keys.length === 0) {
    return { rows: [], receipt: { source: 'jira-release-search', query: 'story', pageCount: 0, itemCount: 0, status: 'complete' } }
  }
  try {
    const result = await adapter.searchJqlPages(jiraConfig, {
      jql: `parent in (${keys.join(', ')}) AND type IN (Story, Task)`,
      fields: ['issuetype', 'parent'],
      maxResults: 100,
    })
    const issues = storyIssuesFromSearch(result)
    if (!Number.isInteger(result.pageCount) || result.pageCount < 1) {
      throw new Error('release story search did not return a valid pageCount')
    }
    return {
      rows: issues.map(mapChildIssue),
      receipt: { source: 'jira-release-search', query: 'story', pageCount: result.pageCount, itemCount: issues.length, status: 'complete' },
    }
  } catch (error) {
    throw Object.assign(new Error(`release story acquisition failed: ${error.message}`), {
      acquisitionReceipt: { source: 'jira-release-search', query: 'story', pageCount: 0, itemCount: 0, status: 'failed' },
      cause: error,
    })
  }
}

const acquisitionOf = (attempts, failures, receipts = []) => ({
  status: failures.length === 0 ? 'complete' : attempts === failures.length ? 'failed' : 'partial',
  failures,
  receipts,
})

const storyKeysByFeature = (features, stories) => Object.fromEntries(
  features.map((feature) => {
    const key = featureKeyOf(feature)
    return [key, (stories ?? []).filter((row) => row.parentKey === key).map((row) => row.key)]
  }),
)

const issueKeysForFeature = (featureKey, storyKeys) => [featureKey, ...storyKeys]

function prsForFeature({ featureKey, storyKeys, comments, hits, owners }) {
  const keys = issueKeysForFeature(featureKey, storyKeys)
  const fromComments = extractPrsFromComments(keys.flatMap((key) => comments[key] ?? []))
  const fromSearch = keys.flatMap((key) => discoverFeaturePrs({
    comments: [],
    searchHits: hits[key],
    key,
    owners,
  }))
  return uniquePrs([...fromComments, ...fromSearch])
}

export async function harvestReleasePrs({
  adapter,
  github,
  features,
  stories,
  jiraConfig,
  config,
  release,
} = {}) {
  const featureRows = Array.isArray(features) ? features : []
  const owners = ownersOf(config)
  const storiesByFeature = storyKeysByFeature(featureRows, stories)
  const allKeys = [...new Set(featureRows.flatMap((feature) => (
    issueKeysForFeature(featureKeyOf(feature), storiesByFeature[featureKeyOf(feature)] ?? [])
  )).filter(Boolean))]
  const commentResult = await harvestComments({ adapter, keys: allKeys, jiraConfig })
  const hitResult = await searchGithub({ github, keys: allKeys, owners })
  const prsByFeature = Object.fromEntries(featureRows.map((feature) => {
    const key = featureKeyOf(feature)
    return [key, prsForFeature({
      featureKey: key,
      storyKeys: storiesByFeature[key] ?? [],
      comments: commentResult.comments,
      hits: hitResult.hits,
      owners,
    })]
  }))
  return {
    ...releasePrsSidecar({ release, features: featureRows, storiesByFeature, prsByFeature }),
    acquisition: acquisitionOf(
      commentResult.attempts + hitResult.attempts,
      [...commentResult.failures, ...hitResult.failures],
      hitResult.receipts,
    ),
  }
}
