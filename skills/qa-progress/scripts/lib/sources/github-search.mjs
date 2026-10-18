import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { readError, readStatusOf } from './read-status.mjs'

// GitHub search is capped at 1000 results; a cap or a short page is an explicit
// omission and keeps the population partial.
export const SEARCH_CAP = 1000
export const PER_PAGE = 100

const pageReceipt = (response, index) => ({ index, issueCount: response.items?.length ?? 0,
  responseDigest: digestValue(response), reportedTotal: response.total_count ?? null })

function omissionsOf(reportedTotal, acquired, lastPage) {
  const capped = reportedTotal > SEARCH_CAP ? [{ code: 'search-cap', reportedTotal, readable: SEARCH_CAP }] : []
  const short = acquired < Math.min(reportedTotal, SEARCH_CAP) ? [{ code: 'page-ended-early', page: lastPage, acquired }] : []
  return [...capped, ...short]
}

async function traverse(definition, searchPage) {
  let responses = [], items = []
  for (let page = 1; ; page += 1) {
    const response = await searchPage({ query: definition.query, page, perPage: PER_PAGE })
    responses = [...responses, response]
    items = [...items, ...(response.items ?? [])]
    const done = items.length >= Math.min(response.total_count ?? 0, SEARCH_CAP) || (response.items ?? []).length === 0
    if (done) return { responses, items, reportedTotal: response.total_count ?? 0, lastPage: page }
  }
}

export async function readPullRequestSearch(definition, searchPage) {
  if (!searchPage) return { status: 'unavailable', terminalReached: false, pages: [], issues: [], searchCap: SEARCH_CAP,
    omissions: [], error: { status: null, code: 'SOURCE_UNCONFIGURED' } }
  try {
    const { responses, items, reportedTotal, lastPage } = await traverse(definition, searchPage)
    const omissions = omissionsOf(reportedTotal, items.length, lastPage)
    return { status: omissions.length === 0 ? 'complete' : 'partial', terminalReached: omissions.length === 0,
      pages: responses.map(pageReceipt), issues: items, searchCap: SEARCH_CAP, omissions }
  } catch (error) {
    return { status: readStatusOf(error), terminalReached: false, pages: [], issues: [], searchCap: SEARCH_CAP,
      omissions: [], error: readError(error) }
  }
}
