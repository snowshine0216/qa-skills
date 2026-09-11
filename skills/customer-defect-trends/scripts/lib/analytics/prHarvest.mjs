import { runWithSlidingWindow } from '../../../../../lib/sliding-semaphore.mjs'
import {
  discoverFeaturePrs,
  extractPrsFromComments,
  releasePrsSidecar,
  uniquePrs,
} from './prDiscovery.mjs'

const COMMENT_CONCURRENCY = 4
const GITHUB_CONCURRENCY = 1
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

export async function fetchReleaseStories({ adapter, featureKeys, jiraConfig } = {}) {
  const keys = (Array.isArray(featureKeys) ? featureKeys : []).filter(Boolean)
  if (keys.length === 0) return []
  const result = await adapter.searchJqlPages(jiraConfig, {
    jql: `parent in (${keys.join(', ')}) AND type IN (Story, Task)`,
    fields: ['issuetype', 'parent'],
    maxResults: 100,
  })
  return (result?.issues ?? []).map(mapChildIssue)
}

const emptyKeyed = (keys) => Object.fromEntries(keys.map((key) => [key, []]))

async function commentsForKey(adapter, jiraConfig, key) {
  try {
    const comments = await adapter.getAllIssueComments(jiraConfig, key)
    return [key, Array.isArray(comments) ? comments : []]
  } catch {
    return [key, []]
  }
}

async function commentsByKey({ adapter, keys, jiraConfig }) {
  if (typeof adapter?.getAllIssueComments !== 'function') return emptyKeyed(keys)
  const rows = await runWithSlidingWindow(
    keys.map((key) => async () => commentsForKey(adapter, jiraConfig, key)),
    COMMENT_CONCURRENCY,
  )
  return Object.fromEntries(rows)
}

async function hitsForKey(github, key, owners) {
  const pages = await Promise.all(owners.map(async (owner) => {
    try {
      const page = await github.searchPullRequests({ query: key, owner })
      return Array.isArray(page) ? page : []
    } catch {
      return []
    }
  }))
  return pages.flat()
}

async function searchHitsByKey({ github, keys, owners }) {
  if (typeof github?.searchPullRequests !== 'function') return emptyKeyed(keys)
  const rows = await runWithSlidingWindow(
    keys.map((key) => async () => [key, await hitsForKey(github, key, owners)]),
    GITHUB_CONCURRENCY,
  )
  return Object.fromEntries(rows)
}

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
  const comments = await commentsByKey({ adapter, keys: allKeys, jiraConfig })
  const hits = await searchHitsByKey({ github, keys: allKeys, owners })
  const prsByFeature = Object.fromEntries(featureRows.map((feature) => {
    const key = featureKeyOf(feature)
    return [key, prsForFeature({
      featureKey: key,
      storyKeys: storiesByFeature[key] ?? [],
      comments,
      hits,
      owners,
    })]
  }))
  return releasePrsSidecar({ release, features: featureRows, storiesByFeature, prsByFeature })
}
