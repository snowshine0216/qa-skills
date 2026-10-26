import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { readError, readStatusOf } from '../sources/read-status.mjs'
const CAP = 1000, SIZE = 100
const population = issues => new Set(issues.map(item => item.number ?? item.id)).size
export async function readHistoryPulls(definition, reader) {
  if (!reader) return { status: 'unavailable', terminalReached: false, pages: [], issues: [], omissions: [],
    error: { code: 'SOURCE_UNCONFIGURED', status: null } }
  let pages = [], issues = [], omissions = [], terminalReached = false
  try {
    for (let page = 1; page <= CAP / SIZE; page++) {
      const response = await reader({ query: definition.query, page, perPage: SIZE })
      const items = response.items ?? [], total = response.total_count
      const previousCount = population(issues)
      pages = [...pages, { index: page - 1, issueCount: items.length, reportedTotal: total ?? null,
        responseDigest: digestValue(response), incompleteResults: response.incomplete_results === true }]
      issues = [...issues, ...items].slice(0, CAP)
      const count = population(issues)
      if (count - previousCount < items.length) omissions = [...omissions, { code: 'pagination-gap', page }]
      if (response.incomplete_results) omissions = [...omissions, { code: 'incomplete-results', page }]
      if (!Number.isSafeInteger(total) || total < 0) omissions = [...omissions, { code: 'missing-result-total', page }]
      if (total > CAP) omissions = [...omissions, { code: 'search-cap', reportedTotal: total }]
      if (count >= (total ?? Infinity)) { terminalReached = true; break }
      if (items.length < SIZE) omissions = [...omissions, { code: 'page-ended-early', page }]
      if (count === previousCount) break
    }
    return { status: terminalReached && !omissions.length ? 'complete' : 'partial', terminalReached,
      pages, issues, omissions }
  } catch (error) {
    return { status: pages.length ? 'partial' : readStatusOf(error), terminalReached: false,
      pages, issues, omissions, error: readError(error) }
  }
}
