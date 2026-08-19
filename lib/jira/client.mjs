import { getJiraConfig } from '../env.mjs'

export { getJiraConfig }

export const buildAuthHeader = (email, token) =>
  'Basic ' + Buffer.from(`${email}:${token}`).toString('base64')

export const buildRequestOptions = (method, authHeader, body = undefined, signal = undefined) => ({
  method,
  ...(signal ? { signal } : {}),
  headers: {
    Authorization: authHeader,
    Accept: 'application/json',
    ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
  },
  ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
})

export async function jiraRequest(config, method, path, body = undefined) {
  const auth = buildAuthHeader(config.email, config.token)
  const signal = AbortSignal.timeout(config.timeout ?? 30_000)
  const opts = buildRequestOptions(method, auth, body, signal)
  const res = await fetch(`${config.baseUrl}${path}`, opts)
  if (!res.ok) {
    const text = await res.text()
    throw Object.assign(new Error(text), {
      type: 'JIRA_API_ERROR',
      status: res.status,
      retryAfter: res.headers?.get?.('Retry-After') ?? undefined,
    })
  }
  if (res.status === 204) return null
  return res.json()
}

export const getIssue = (config, issueKey) =>
  jiraRequest(config, 'GET', `/rest/api/3/issue/${issueKey}`)

export const addComment = (config, issueKey, adfDoc) =>
  jiraRequest(config, 'POST', `/rest/api/3/issue/${issueKey}/comment`, { body: adfDoc })

export const setAssignee = (config, issueKey, accountId) =>
  jiraRequest(config, 'PUT', `/rest/api/3/issue/${issueKey}/assignee`, { accountId })

export const searchIssues = (config, jql, fields = []) =>
  jiraRequest(config, 'POST', '/rest/api/3/issue/search', { jql, fields })

export const getIssueRemoteLinks = (config, issueKey) =>
  jiraRequest(config, 'GET', `/rest/api/3/issue/${issueKey}/remotelink`)

export const getIssueComments = (config, issueKey) =>
  jiraRequest(config, 'GET', `/rest/api/3/issue/${issueKey}/comment?maxResults=100`)

const requiredArrayField = (page, field, context) => {
  if (!Array.isArray(page?.[field])) {
    throw Object.assign(
      new Error(`Jira ${context} response field ${field} must be an array`),
      { type: 'JIRA_RESPONSE_ERROR' }
    )
  }
  return page[field]
}

export async function searchJqlPages(config, requestBody, deps = {}) {
  const request = deps.request ?? jiraRequest
  let nextPageToken
  let issues = []
  let pageCount = 0
  let seenTokens = []

  do {
    const body = {
      ...requestBody,
      ...(nextPageToken ? { nextPageToken } : {}),
    }
    const page = await request(config, 'POST', '/rest/api/3/search/jql', body)
    issues = [...issues, ...requiredArrayField(page, 'issues', 'search')]
    pageCount += 1
    nextPageToken = page?.nextPageToken
    if (nextPageToken && seenTokens.includes(nextPageToken)) {
      throw new Error(`Jira repeated nextPageToken: ${nextPageToken}`)
    }
    if (nextPageToken) seenTokens = [...seenTokens, nextPageToken]
  } while (nextPageToken)

  return { issues, pageCount }
}

async function collectOffsetPages(config, pathFor, itemsFrom, deps = {}) {
  const request = deps.request ?? jiraRequest
  const pageSize = deps.pageSize ?? 100
  let startAt = 0
  let items = []

  while (true) {
    const page = await request(config, 'GET', pathFor(startAt, pageSize))
    const pageItems = itemsFrom(page)
    items = [...items, ...pageItems]
    const total = Number(page?.total ?? items.length)
    if (items.length >= total) return items
    if (pageItems.length === 0) {
      throw new Error(`Jira pagination stopped at ${items.length} of ${total} items`)
    }
    startAt += pageItems.length
  }
}

export const getAllIssueComments = (config, issueKey, deps = {}) =>
  collectOffsetPages(
    config,
    (startAt, pageSize) =>
      `/rest/api/3/issue/${issueKey}/comment?startAt=${startAt}&maxResults=${pageSize}`,
    (page) => requiredArrayField(page, 'comments', 'comments'),
    deps
  )

export const getAllIssueChangelog = (config, issueKey, deps = {}) =>
  collectOffsetPages(
    config,
    (startAt, pageSize) =>
      `/rest/api/3/issue/${issueKey}/changelog?startAt=${startAt}&maxResults=${pageSize}`,
    (page) => requiredArrayField(page, 'values', 'changelog'),
    deps
  )

export const getJiraFields = (config, deps = {}) =>
  (deps.request ?? jiraRequest)(config, 'GET', '/rest/api/3/field')
