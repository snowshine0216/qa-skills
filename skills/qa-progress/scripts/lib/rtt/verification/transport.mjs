import { jiraRequest } from '../../../../../../lib/jira/client.mjs'
import { getJiraConfig } from '../../../../../../lib/env.mjs'
import { AI_VERIFY_SOURCE_IDS, definitionsFor, JIRA_SITE } from '../../sources/definitions.mjs'
import { packageRequest } from '../../sources/adapters.mjs'
import { allowedVerificationQuery } from './query.mjs'

const SEARCH = '/rest/api/3/search/jql'
const PAGE = /^\/rest\/api\/3\/issue\/([A-Z][A-Z0-9]*-\d+)\/(comment|changelog)\?startAt=(\d+)&maxResults=100$/
const refused = code => Object.assign(new Error(code), { type: code })

function allowedSearch(body) {
  if (!body || Object.keys(body).some(key => !['jql', 'fields', 'maxResults', 'nextPageToken'].includes(key))) return false
  if (body.maxResults !== 100 || (body.nextPageToken != null &&
    (typeof body.nextPageToken !== 'string' || !body.nextPageToken.trim()))) return false
  return definitionsFor(AI_VERIFY_SOURCE_IDS.map(sourceId => ({ sourceId }))).some(definition =>
    allowedVerificationQuery(definition.sourceId, body.jql) && JSON.stringify(body.fields) === JSON.stringify(definition.fields))
}

export function verificationRequest(request) {
  return async (config, method, path, body) => {
    const page = typeof path === 'string' ? PAGE.exec(path) : null
    const read = method === 'POST' && path === SEARCH && allowedSearch(body)
    const get = method === 'GET' && page && Number.isSafeInteger(Number(page[3])) && body == null
    if (!read && !get) throw refused('READ_REQUEST_REFUSED')
    return request(config, method, path, body)
  }
}

export function replayVerificationRequest(sourcePackage) {
  const legacy = packageRequest(sourcePackage)
  return verificationRequest(async (config, method, path, body) => {
    const page = method === 'GET' ? PAGE.exec(path) : null
    if (!page) return legacy(config, method, path, body)
    const [ , key, kind, startAt] = page
    const entry = sourcePackage[kind === 'comment' ? 'comments' : 'changelog']?.[key]
    if (kind === 'changelog' && !entry?.pages) return legacy(config, method, path, body)
    const retained = entry?.pages?.find(candidate => candidate.startAt === Number(startAt))
    if (!retained) throw refused('REPLAY_PAGE_UNAVAILABLE')
    if (retained.error) throw Object.assign(refused('REPLAY_PAGE_FAILED'), { status: retained.error.status })
    return structuredClone(retained.response)
  })
}

export function liveVerificationRequest(loadConfig = getJiraConfig) {
  try {
    const config = loadConfig(), url = new URL(config.baseUrl)
    if (url.origin !== `https://${JIRA_SITE}` || !['', '/'].includes(url.pathname) || url.search || url.hash || url.username || url.password) return null
    return { site: JIRA_SITE, request: verificationRequest((_, method, path, body) => jiraRequest(config, method, path, body)) }
  } catch { return null }
}
