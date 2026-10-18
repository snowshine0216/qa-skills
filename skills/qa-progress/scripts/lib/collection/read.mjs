import { readSearch } from '../sources/search.mjs'
import { readHistories } from '../sources/history.mjs'
import { needsHistory } from '../inventory/customer.mjs'

const UNCONFIGURED = { status: 'unavailable', terminalReached: false, pages: [], issues: [],
  error: { status: null, code: 'SOURCE_UNCONFIGURED' } }

// Known identities that left a complete current read are re-read so their
// history explains the departure (owner move, marker removal).
function departedIdentities(search, previous) {
  if (search.status !== 'complete') return []
  const current = new Set(search.issues.map(issue => issue.id))
  return (previous?.members ?? []).filter(member => !current.has(member.issueId))
    .map(member => ({ id: member.issueId, key: member.key }))
}

function historyTargets({ definition, search, previous, periodStart }) {
  const observed = definition.kind === 'customer'
    ? search.issues.filter(issue => needsHistory(issue, periodStart))
    : search.issues
  return [...observed, ...departedIdentities(search, previous)].map(issue => ({ id: issue.id, key: issue.key }))
}

export async function readSource({ definition, request, previous, periodStart }) {
  if (!request) return { search: UNCONFIGURED, histories: [] }
  const search = await readSearch(definition, request)
  const histories = await readHistories(historyTargets({ definition, search, previous, periodStart }), request)
  return { search, histories }
}
