import { extractPrsFromComments, uniquePrs } from '../analytics/prDiscovery.mjs'
import { canonicalJson } from '../classification/digest.mjs'
import { sha256Hex } from '../evidence/identity.mjs'
import {
  captureGithubResponse,
  readGhPullRequestFilesPage,
  searchGhPullRequestsPage,
  viewGhPullRequestPage,
} from '../analytics/githubAdapter.mjs'
import { cachedSource, persistSourceCapture, sourceCacheKey } from './caseAcquisitionBudget.mjs'

export { captureGithubResponse }

const SECRET = /password|secret|token|credentials/i
export const searchCasePullRequestsPage = searchGhPullRequestsPage

function sanitizeValue(value) {
  if (Array.isArray(value)) return value.map(sanitizeValue)
  if (value == null || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !SECRET.test(key))
      .map(([key, nested]) => [key, sanitizeValue(nested)]),
  )
}

export function captureProviderPayload(value) {
  const bytes = canonicalJson(value)
  const sanitized = canonicalJson(sanitizeValue(value))
  return Object.freeze({
    representation: 'canonical-provider-json/v1',
    bytes,
    byteLength: Buffer.byteLength(bytes, 'utf8'),
    contentDigest: sha256Hex(bytes),
    wireBytesDigest: null,
    sanitizedDerivative: sanitized,
    sanitizedDerivativeDigest: sha256Hex(sanitized),
  })
}

function commentPath(key, startAt) {
  return `/rest/api/3/issue/${encodeURIComponent(key)}/comment?maxResults=100&startAt=${startAt}`
}

async function fetchCommentPage({
  adapter, config, requestBudget, sourceCapture, key, startAt = 0, page = 1,
}) {
  const charged = requestBudget?.charge?.({ kind: 'jira-comments', page, provider: 'jira' })
    ?? { allowed: true }
  if (!charged.allowed) {
    return { limit: true, continuation: { reason: charged.reason, startAt }, body: null, capture: null, comments: [] }
  }
  const body = await adapter.request(config, 'GET', commentPath(key, startAt))
  const capture = captureProviderPayload(body)
  sourceCapture?.record?.({ kind: 'jira-comments', page, startAt, capture, key })
  return {
    limit: false, body, capture, startAt,
    comments: Array.isArray(body?.comments) ? body.comments : [],
  }
}

export async function fetchCaseCommentPage(input) {
  if (input?.sources?.fetchCaseCommentPage) return input.sources.fetchCaseCommentPage(input)
  return fetchCommentPage(input)
}

function finishComments(pages, status, reason, continuation) {
  const comments = pages.flatMap((page) => page.comments)
  return {
    pages, status, reason, complete: status === 'captured', continuation, comments,
    pageCount: pages.length, itemCount: comments.length,
    serverHasMore: continuation != null, captures: pages.map((page) => page.capture),
  }
}

async function fetchCaseComments({
  adapter, config, requestBudget, sourceCapture, key, pageCeiling = 3,
}) {
  const walk = async (startAt, pages, seen) => {
    if (pages.length >= pageCeiling) {
      return finishComments(pages, 'truncated', 'comment-page-ceiling', { startAt })
    }
    const page = await fetchCommentPage({
      adapter, config, requestBudget, sourceCapture, key, startAt, page: pages.length + 1,
    })
    if (page.limit) {
      return finishComments(pages, 'truncated', page.continuation?.reason ?? 'request-ceiling', { startAt })
    }
    const ids = page.comments.map((row) => String(row.id))
    const duplicate = ids.some((id) => seen.has(id)) || new Set(ids).size !== ids.length
    const nextStart = startAt + page.comments.length
    const stacked = [...pages, page]
    const total = page.body?.total
    if (duplicate) return finishComments(stacked, 'truncated', 'duplicate-comment-page', { startAt })
    if (page.comments.length === 0 && (total == null || nextStart < total)) {
      return finishComments(stacked, 'truncated', 'empty-nonterminal-page', { startAt })
    }
    if (page.body?.startAt != null && page.body.startAt !== startAt) {
      return finishComments(stacked, 'truncated', 'startAt-mismatch', { startAt })
    }
    if (total == null) return finishComments(stacked, 'truncated', 'total-unavailable', { startAt: nextStart })
    if (nextStart >= total) return finishComments(stacked, 'captured', null, null)
    return walk(nextStart, stacked, new Set([...seen, ...ids]))
  }
  return walk(0, [], new Set())
}

export function createCaseAcquisitionSources({
  adapter, config = {}, requestBudget, sourceCapture, githubExec, sourceManifest,
} = {}) {
  const deps = { adapter, config, requestBudget, sourceCapture }
  return {
    async getIssue(key) {
      const charged = requestBudget?.charge?.({ kind: 'jira-issue', page: 1, provider: 'jira' })
        ?? { allowed: true }
      if (!charged.allowed) return { limit: true, decision: charged, issue: null, capture: null }
      const issue = await adapter.getIssue(config, key)
      const capture = captureProviderPayload(issue)
      sourceCapture?.record?.({ kind: 'jira-issue', key, capture })
      return { limit: false, issue, capture }
    },
    fetchCaseCommentPage: (input) => fetchCommentPage({ ...deps, ...input }),
    fetchCaseComments: (input) => fetchCaseComments({
      ...deps, pageCeiling: input?.pageCeiling ?? 3, ...input,
    }),
    searchCasePullRequestsPage: (input) => searchGhPullRequestsPage({
      exec: githubExec, requestBudget, sourceCapture, sourceManifest, ...input,
    }),
    viewPullRequest: (input) => viewGhPullRequestPage({
      exec: githubExec, requestBudget, sourceCapture, sourceManifest, ...input,
    }),
    readPullRequestFiles: (input) => readGhPullRequestFilesPage({
      exec: githubExec, requestBudget, sourceCapture, ...input,
    }),
  }
}

async function takeIssue(sources, cache, root, key) {
  return cachedSource(cache, 'jira-issue', key, async () => {
    try {
      const row = await sources.getIssue(key)
      if (!row.limit) await persistSourceCapture(root, 'jira-issue', row.capture)
      return row
    } catch {
      return { limit: false, issue: null, capture: null, unreachable: true }
    }
  })
}

async function takeComments(sources, cache, root, key) {
  return cachedSource(cache, 'jira-comments', key, async () => {
    try {
      const walked = await sources.fetchCaseComments({ key })
      const capture = captureProviderPayload({
        comments: walked.comments, pageCount: walked.pageCount, complete: walked.complete,
        total: walked.pages.at(-1)?.body?.total ?? null,
      })
      await persistSourceCapture(root, 'jira-comments', capture)
      return { ...walked, walked, capture, limit: false }
    } catch {
      return { comments: [], walked: { comments: [] }, capture: null, limit: false, unreachable: true }
    }
  })
}

export async function captureDeclaredSources({
  sources, cache, root, issueKeys, sourceKeys, budget, sourceManifest,
}) {
  for (const key of issueKeys) {
    await takeIssue(sources, cache, root, key)
    await takeComments(sources, cache, root, key)
  }
  const searches = []
  for (const query of sourceKeys.slice(0, budget.maxSearchPages)) {
    searches.push(await cachedSource(cache, 'github-search', query, async () => {
      const page = await sources.searchCasePullRequestsPage({ query, page: 1 })
      if (page.capture) await persistSourceCapture(root, 'github-search', page.capture)
      return page
    }))
  }
  const comments = issueKeys.flatMap((key) => extractPrsFromComments(
    cache.get(sourceCacheKey('jira-comments', key))?.comments
      ?? cache.get(sourceCacheKey('jira-comments', key))?.walked?.comments ?? [],
  ))
  const fromSearch = searches.flatMap((page) => (page.items ?? []).map((item) => ({
    owner: sourceManifest?.owner, repo: sourceManifest?.repo, number: item.number,
  })))
  for (const pr of uniquePrs([...comments, ...fromSearch]).slice(0, budget.maxUniquePrs)) {
    await cachedSource(cache, 'github-pr', `${pr.owner}/${pr.repo}#${pr.number}`, async () => {
      const meta = await sources.viewPullRequest(pr)
      if (meta.capture) await persistSourceCapture(root, 'github-pr', meta.capture)
      const files = meta.limit ? null : await sources.readPullRequestFiles({ ...pr, page: 1 })
      if (files?.capture) await persistSourceCapture(root, 'github-files', files.capture)
      return { meta, files, capture: meta.capture, limit: meta.limit === true }
    })
  }
  return { cache, searches }
}
