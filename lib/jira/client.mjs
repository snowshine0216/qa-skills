import { getJiraConfig } from '../env.mjs'

export { getJiraConfig }

export const buildAuthHeader = (email, token) =>
  'Basic ' + Buffer.from(`${email}:${token}`).toString('base64')

export const buildRequestOptions = (method, authHeader, body = undefined) => ({
  method,
  headers: {
    Authorization: authHeader,
    Accept: 'application/json',
    ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
  },
  ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
})

export async function jiraRequest(config, method, path, body = undefined) {
  const auth = buildAuthHeader(config.email, config.token)
  const opts = buildRequestOptions(method, auth, body)
  const res = await fetch(`${config.baseUrl}${path}`, opts)
  if (!res.ok) {
    const text = await res.text()
    throw Object.assign(new Error(text), { type: 'JIRA_API_ERROR', status: res.status })
  }
  if (res.status === 204) return null
  return res.json()
}

export const getIssue = (config, issueKey) =>
  jiraRequest(config, 'GET', `/rest/api/3/issue/${issueKey}`)

export const addComment = (config, issueKey, adfDoc) =>
  jiraRequest(config, 'POST', `/rest/api/3/issue/${issueKey}/comment`, { body: adfDoc })

export const searchIssues = (config, jql, fields = []) =>
  jiraRequest(config, 'POST', '/rest/api/3/issue/search', { jql, fields })

export const getIssueRemoteLinks = (config, issueKey) =>
  jiraRequest(config, 'GET', `/rest/api/3/issue/${issueKey}/remotelink`)

export const getIssueComments = (config, issueKey) =>
  jiraRequest(config, 'GET', `/rest/api/3/issue/${issueKey}/comment?maxResults=100`)
