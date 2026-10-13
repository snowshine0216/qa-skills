import { getJiraConfig, jiraRequest, getAllIssueComments, getAllIssueChangelog } from '../../../../../../lib/jira/client.mjs'
import { assertSafeContent } from '../../../../../../lib/q4-workflow/evidence/safety.mjs'
import { FACT_FIELDS } from './contract.mjs'

function validateQuery(query) {
  const keys = ['issueKey', 'resources', 'permitted', 'principal', 'permittedScope', 'version', 'asOf', 'fieldBindings', 'method']
  if (!query || Object.keys(query).some(key => !keys.includes(key)) ||
    !/^[A-Z][A-Z0-9]+-[1-9]\d*$/.test(query.issueKey) || (query.method && query.method !== 'GET') ||
    !Array.isArray(query.resources) || !query.resources.length || query.resources.some(resource => !['issue', 'comments', 'history', 'links'].includes(resource)) ||
    !query.principal || !query.permittedScope) throw new Error('READ_ONLY_JIRA_RESOURCE')
  for (const binding of query.fieldBindings ?? []) {
    if (!FACT_FIELDS.includes(binding.field) || !binding.authority || !Array.isArray(binding.path) || !binding.path.length ||
      binding.path.some(key => !/^[a-zA-Z0-9_]+$/.test(String(key)) || ['__proto__', 'prototype', 'constructor'].includes(key))) throw new Error('READ_ONLY_JIRA_RESOURCE')
  }
  assertSafeContent(query)
}

const valueAt = (value, path) => path.reduce((item, key) => item?.[key], value)

function factsFrom(data, bindings, config, historical = false) {
  return bindings.flatMap(binding => {
    const value = valueAt(data, binding.path)
    if (value === undefined) return []
    if ([config.email, config.token].some(secret => secret && JSON.stringify(value).includes(secret))) return []
    try { assertSafeContent(value) } catch { return [] }
    return [{ field: binding.field, value, authority: binding.authority, temporal: historical ? 'historical' : 'current',
      ...(historical ? { eventAt: data.created } : {}) }]
  })
}

function snapshot(query, resource, clock, facts = [], status = 'not-read', omissions = []) {
  return { permitted: true, sanitized: true, facts, receipt: { sourceId: 'jira:' + query.issueKey + ':' + resource,
    resource: query.issueKey + '/' + resource, kind: 'jira-' + resource, principal: query.principal,
    permittedScope: query.permittedScope, version: query.version ?? { state: 'unknown' }, asOf: query.asOf ?? null,
    extractedAt: clock(), status, presence: ['complete', 'partial'].includes(status) ?
      facts.length ? 'successful-with-results' : status === 'complete' ? 'successfully-empty' : 'unknown' : 'unknown',
    coverage: 'Explicit supported field bindings only', omissions } }
}

const readStatus = error => [401, 403].includes(error?.status) ? 'denied' :
  [502, 503, 504].includes(error?.status) || ['ECONNREFUSED', 'ENOTFOUND'].includes(error?.code) ? 'unavailable' : 'failed'

async function readResource(query, resource, { request, config, clock }) {
  if (query.permitted !== true) return snapshot(query, resource, clock)
  let pages = [], settings
  const pathRoot = '/rest/api/3/issue/' + query.issueKey
  const bounded = async (loaded, method, path) => {
    const allowed = [pathRoot, pathRoot + '/remotelink']
    const paginated = ['comment', 'changelog'].some(leaf => new RegExp('^' + pathRoot + '/' + leaf + '\\?startAt=\\d+&maxResults=100$').test(path))
    if (method !== 'GET' || (!allowed.includes(path) && !paginated)) throw new Error('READ_ONLY_JIRA_RESOURCE')
    const page = await request(loaded, method, path)
    pages = [...pages, page]
    return page
  }
  try {
    settings = config()
    const data = resource === 'comments' ? await getAllIssueComments(settings, query.issueKey, { request: bounded }) :
      resource === 'history' ? await getAllIssueChangelog(settings, query.issueKey, { request: bounded }) :
        await bounded(settings, 'GET', pathRoot + (resource === 'links' ? '/remotelink' : ''))
    const facts = resource === 'history' ? data.flatMap(event => factsFrom(event, query.fieldBindings ?? [], settings, true)) :
      factsFrom(data, query.fieldBindings ?? [], settings)
    const expected = (query.fieldBindings?.length ?? 0) * (resource === 'history' ? data.length : Array.isArray(data) && !data.length ? 0 : 1)
    const missing = facts.length < expected
    return snapshot(query, resource, clock, facts, missing ? 'partial' : 'complete',
      missing ? ['Unsupported, unsafe or missing mapped fields'] : [])
  } catch (error) {
    const values = pages.flatMap(page => resource === 'history' ? Array.isArray(page?.values) ? page.values : [] :
      Array.isArray(page?.comments) ? page.comments : [])
    const facts = resource === 'history' ? values.flatMap(event => factsFrom(event, query.fieldBindings ?? [], settings ?? {}, true)) :
      factsFrom(values, query.fieldBindings ?? [], settings ?? {})
    return snapshot(query, resource, clock, facts, pages.length ? 'partial' : readStatus(error), ['Source coverage: ' + readStatus(error)])
  }
}

export function createJiraReadAdapter({ request = jiraRequest, config = getJiraConfig, clock = () => new Date().toISOString() } = {}) {
  return { read: async query => {
    validateQuery(query)
    const snapshots = []
    for (const resource of query.resources) snapshots.push(await readResource(query, resource, { request, config, clock }))
    return snapshots
  } }
}
