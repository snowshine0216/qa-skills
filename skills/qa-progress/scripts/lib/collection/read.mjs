import { readSearch } from '../sources/search.mjs'
import { readHistories } from '../sources/history.mjs'
import { readPullRequestSearch } from '../sources/github-search.mjs'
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

// T13-03 (amendment R10 Q9) and T13-10: the AI-close and AI-label sources are search-only.
const SEARCH_ONLY_KINDS = ['ai-close', 'ai-label', 'ai-verify']

function historyTargets({ definition, search, previous, periodStart }) {
  if (SEARCH_ONLY_KINDS.includes(definition.kind)) return []
  const observed = definition.kind === 'customer'
    ? search.issues.filter(issue => needsHistory(issue, periodStart))
    : search.issues
  return [...observed, ...departedIdentities(search, previous)].map(issue => ({ id: issue.id, key: issue.key }))
}

// A2: run-level parse failures are kept on the search so projection lists them as gaps.
async function readQaPlans(readers, window) {
  const read = readers.qaPlans ? await readers.qaPlans(window) : { status: 'unavailable', runs: [], skipped: [],
    error: { status: null, code: 'SOURCE_UNCONFIGURED' } }
  return { status: read.status, terminalReached: read.status === 'complete', pages: read.status === 'complete' ? [{ runCount: read.runs.length }] : [],
    issues: read.runs, skipped: read.skipped, error: read.error ?? null }
}

export async function readSource({ definition, readers, previous, periodStart, now }) {
  if (definition.transport === 'qa-plans') return { search: await readQaPlans(readers, { start: periodStart, end: now }), histories: [] }
  if (definition.transport === 'rtt') {
    const read = readers.rtt ? await readers.rtt() : { status: 'unavailable', members: [], qualified: false,
      error: { status: null, code: 'SOURCE_UNCONFIGURED' } }
    return { search: { status: read.status, terminalReached: read.status === 'complete', pages: read.status === 'complete' ? [{ members: read.members }] : [],
      issues: read.members ?? [], error: read.error, qualified: read.qualified === true, query: read.query,
      parameterVersion: read.parameterVersion }, histories: [] }
  }
  if (definition.transport === 'github') return { search: await readPullRequestSearch(definition, readers.github), histories: [] }
  if (!readers.jira) return { search: UNCONFIGURED, histories: [] }
  const search = await readSearch(definition, readers.jira)
  const histories = await readHistories(historyTargets({ definition, search, previous, periodStart }), readers.jira)
  return { search, histories }
}
