import { jiraRequest } from '../../../../../lib/jira/client.mjs'
import { getJiraConfig } from '../../../../../lib/env.mjs'

const SEARCH_PATH = '/rest/api/3/search/jql'
const CHANGELOG_PATH = /^\/rest\/api\/3\/issue\/([A-Z][A-Z0-9]*-\d+)\/changelog\?startAt=(\d+)&maxResults=\d+$/
const jiraError = (status, type = 'JIRA_API_ERROR') => Object.assign(new Error(type), { type, status })

function packagedSearch(sourcePackage, body) {
  const entry = sourcePackage.search?.find(candidate => candidate.jql === body.jql)
  if (!entry) throw jiraError(400, 'UNEXPECTED_QUERY')
  const page = entry.pages.find(candidate => candidate.token === (body.nextPageToken ?? null))
  if (!page) throw jiraError(400, 'UNEXPECTED_PAGE')
  if (page.error) throw jiraError(page.error.status)
  return structuredClone(page.response)
}

function packagedChangelog(sourcePackage, key, startAt) {
  const entry = sourcePackage.changelog?.[key]
  if (!entry) throw jiraError(404)
  if (entry.error) throw jiraError(entry.error.status)
  const values = startAt === 0 ? entry.values : []
  return { startAt, total: entry.values.length, values: structuredClone(values) }
}

// Read-only replay of a retained source package; any other request is refused.
export function packageRequest(sourcePackage) {
  if (sourcePackage?.schema !== 'qa-progress-source-package/v1') throw new Error('INVALID_SOURCE_PACKAGE')
  return async (_config, method, path, body) => {
    if (method === 'POST' && path === SEARCH_PATH) return packagedSearch(sourcePackage, body)
    const changelog = method === 'GET' ? CHANGELOG_PATH.exec(path) : null
    if (changelog) return packagedChangelog(sourcePackage, changelog[1], Number(changelog[2]))
    throw jiraError(405, 'WRITE_REFUSED')
  }
}

const isReadRequest = (method, path) => (method === 'POST' && path === SEARCH_PATH) ||
  (method === 'GET' && CHANGELOG_PATH.test(path))

// Live reads use the existing Jira client; unset configuration is a visible
// unavailable source, never an empty census.
export function liveRequest(loadJiraConfig = getJiraConfig) {
  let config
  try { config = loadJiraConfig() } catch { return null }
  return async (_config, method, path, body) => {
    if (!isReadRequest(method, path)) throw jiraError(405, 'WRITE_REFUSED')
    return jiraRequest(config, method, path, body)
  }
}
