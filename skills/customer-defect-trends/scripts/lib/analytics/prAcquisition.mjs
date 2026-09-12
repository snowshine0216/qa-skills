import { runWithSlidingWindow } from '../../../../../lib/sliding-semaphore.mjs'

const COMMENT_CONCURRENCY = 4
const GITHUB_CONCURRENCY = 1
const emptyKeyed = (keys) => Object.fromEntries(keys.map((key) => [key, []]))
const failureOf = (source, key, error) => ({ source, key, reason: error?.code ?? error?.name ?? 'acquisition-failed' })
const receipt = ({ key, owner, hits, failure }) => ({
  source: 'github-pr-search', query: `${key}@${owner}`, pagination: 'gh-search-limit-1000',
  pageCount: failure == null ? 1 : 0, itemCount: Array.isArray(hits) ? hits.length : 0, status: failure == null ? 'complete' : 'failed',
})

async function commentForKey(adapter, jiraConfig, key) {
  try {
    const comments = await adapter.getAllIssueComments(jiraConfig, key)
    if (!Array.isArray(comments)) {
      throw Object.assign(new Error('Jira comments did not return an array'), { code: 'invalid-comments-payload' })
    }
    return { key, comments, failure: null }
  } catch (error) {
    return { key, comments: [], failure: failureOf('jira-comments', key, error) }
  }
}

export async function harvestComments({ adapter, keys, jiraConfig }) {
  if (typeof adapter?.getAllIssueComments !== 'function') {
    return { comments: emptyKeyed(keys), attempts: keys.length, failures: keys.map((key) => failureOf('jira-comments', key, { name: 'adapter-unavailable' })) }
  }
  const rows = await runWithSlidingWindow(keys.map((key) => () => commentForKey(adapter, jiraConfig, key)), COMMENT_CONCURRENCY)
  return {
    comments: Object.fromEntries(rows.map((row) => [row.key, row.comments])),
    attempts: rows.length, failures: rows.flatMap((row) => row.failure == null ? [] : [row.failure]),
  }
}

async function hitsForKey(github, key, owners) {
  const pages = await Promise.all(owners.map(async (owner) => {
    try {
      const hits = await github.searchPullRequests({ query: key, owner })
      return { hits, failure: null, receipt: receipt({ key, owner, hits }) }
    } catch (error) {
      const failure = failureOf('github-search', key, error)
      return { hits: [], failure, receipt: receipt({ key, owner, hits: [], failure }) }
    }
  }))
  return { key, hits: pages.flatMap((page) => Array.isArray(page.hits) ? page.hits : []), failures: pages.flatMap((page) => page.failure == null ? [] : [page.failure]), receipts: pages.map((page) => page.receipt) }
}

export async function searchGithub({ github, keys, owners }) {
  if (typeof github?.searchPullRequests !== 'function') {
    const failures = keys.map((key) => failureOf('github-search', key, { name: 'adapter-unavailable' }))
    return { hits: emptyKeyed(keys), attempts: keys.length, failures, receipts: failures.map((failure) => receipt({ key: failure.key, owner: 'unknown', hits: [], failure })) }
  }
  const rows = await runWithSlidingWindow(keys.map((key) => () => hitsForKey(github, key, owners)), GITHUB_CONCURRENCY)
  return {
    hits: Object.fromEntries(rows.map((row) => [row.key, row.hits])), attempts: rows.length * owners.length,
    failures: rows.flatMap((row) => row.failures), receipts: rows.flatMap((row) => row.receipts),
  }
}
