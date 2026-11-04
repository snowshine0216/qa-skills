// M3: the queries one Sync source ran, read from what the read sealed (pure; the caller supplies parsed evidence).
// Each adapter keeps its search outcome in a different place; this module flattens them into one shape.

const ADAPTERS = {
  'jira-rtt/v1': { provider: 'jira', language: 'jql' },
  'jira-issue-attribution/v1': { provider: 'jira', language: 'jql' },
  'jira-rca-candidates/v1': { provider: 'jira', language: 'jql' },
  'github-automation-prs/v1': { provider: 'github', language: 'github' },
}
export const providerOf = adapter => ADAPTERS[adapter]?.provider ?? 'retained-file'

const host = value => typeof value === 'string' && value ? value.replace(/^https?:\/\//, '').replace(/\/.*$/, '') : null

export function siteOf(adapter, descriptor, receipt) {
  if (adapter === 'github-automation-prs/v1') return receipt?.actualScope?.repository ?? descriptor?.repository ?? null
  if (adapter === 'jira-issue-attribution/v1') return host(receipt?.actualScope?.provider ?? descriptor?.provider)
  if (adapter === 'jira-rtt/v1') return host(receipt?.actualScope?.site ?? descriptor?.site)
  if (adapter === 'jira-rca-candidates/v1') return host(descriptor?.site)
  return null
}

const NO_SEARCH = { status: null, terminalReached: null, pages: null, issues: null, error: null }
const issueCount = search => Array.isArray(search.issues) ? search.issues.length :
  (search.pages ?? []).reduce((total, page) => total + (page.issueCount ?? 0), 0)
const outcome = search => search ? { status: search.status ?? null, terminalReached: search.terminalReached ?? null,
  pages: (search.pages ?? []).length, issues: issueCount(search), error: search.error ?? null } : NO_SEARCH

const query = (language, definition, search) => ({ sourceId: definition.sourceId, language, query: definition.query ?? null,
  fields: definition.fields ?? null, pageSize: definition.pageSize ?? null, ...outcome(search) })

const definitionsOf = (descriptor, receipt) => receipt?.actualScope?.definitions ?? descriptor?.definitions ?? []

const searches = {
  'jira-rtt/v1': (definition, evidence) => evidence?.sources?.find(entry => entry.sourceId === definition.sourceId)?.search,
  'jira-issue-attribution/v1': (definition, evidence) => evidence?.reads?.find(read => read.definition?.sourceId === definition.sourceId)?.search,
  'github-automation-prs/v1': (_definition, _evidence, receipt) => receipt?.acquisition,
}

function rcaQueries(descriptor, receipt, evidence) {
  const definition = { sourceId: 'rca-candidates', ...descriptor?.definition, query: evidence?.source?.query ?? descriptor?.definition?.query }
  const search = evidence ? { ...evidence.coverage, issues: evidence.items } : null
  return [query('jql', definition, search)]
}

export function queriesOf(adapter, descriptor, receipt, evidence) {
  if (adapter === 'jira-rca-candidates/v1') return rcaQueries(descriptor, receipt, evidence)
  const searchOf = searches[adapter]
  if (!searchOf) return []
  return definitionsOf(descriptor, receipt).map(definition => query(ADAPTERS[adapter].language, definition, searchOf(definition, evidence, receipt)))
}
