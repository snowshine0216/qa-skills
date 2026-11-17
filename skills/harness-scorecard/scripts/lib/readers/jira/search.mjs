// Token-paged search until the last page. A search is 'complete' only when Jira says isLast.
// status: 'complete' | 'partial' (short/malformed/failed later page, page cap) | 'error' (first page failed).
import { PAGE_SIZE, pageOutcome } from './query.mjs'

const MAX_PAGES = 50

const failed = (acc, name, page, code) => {
  if (code === 'MALFORMED') return { ...acc, status: 'partial', quarantine: [...acc.quarantine, { ref: `jira:search:${name}`, reason: 'MALFORMED', detail: `page ${page}` }] }
  if (page === 0) return { ...acc, status: 'error', error: code }
  return { ...acc, status: 'partial', warnings: [...acc.warnings, { code: 'SEARCH_PAGE_FAILED', search: name, page, error: code }] }
}

const afterPage = (acc, name, page, body) => {
  const outcome = pageOutcome(body)
  if (outcome.kind === 'malformed') return { done: failed(acc, name, page, 'MALFORMED') }
  const next = { ...acc, issues: [...acc.issues, ...outcome.issues] }
  if (outcome.kind === 'last') return { done: { ...next, status: 'complete' } }
  if (outcome.kind === 'incomplete') return { done: { ...next, status: 'partial', warnings: [...next.warnings, { code: 'SEARCH_INCOMPLETE', search: name, page }] } }
  return { next, token: outcome.token }
}

export const searchAll = async (invoke, { name, jql, fields, pageSize = PAGE_SIZE }) => {
  const step = async (acc, token, page) => {
    if (page >= MAX_PAGES) return { ...acc, status: 'partial', warnings: [...acc.warnings, { code: 'SEARCH_PAGE_CAP', search: name }] }
    const result = await invoke(['search', jql, fields.join(','), String(pageSize), ...(token ? [token] : [])])
    if (!result.ok) return failed(acc, name, page, result.code)
    const { done, next, token: nextToken } = afterPage(acc, name, page, result.body)
    return done ?? step(next, nextToken, page + 1)
  }
  return step({ name, issues: [], warnings: [], quarantine: [], error: null }, null, 0)
}

// Several searches of one kind (e.g. chunked key lists) folded into one outcome.
export const mergeSearches = (name, searches) => ({
  name,
  status: searches.some((s) => s.status !== 'complete') ? 'partial' : 'complete',
  issues: searches.flatMap((s) => s.issues),
  warnings: searches.flatMap((s) => [...s.warnings, ...(s.status === 'error' ? [{ code: 'SEARCH_FAILED', search: name, error: s.error }] : [])]),
  quarantine: searches.flatMap((s) => s.quarantine),
  error: null,
})
