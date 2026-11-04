import { AI_VERIFY_SOURCE_IDS, aiVerifyQuery, definitionsFor } from '../../sources/definitions.mjs'
import { newYorkLowerBound } from '../../core/ny-time.mjs'

// M1: a live RTT Sync reads only labelled issues updated since the Sync start. Any verification event inside the
// window updates its issue, so the bound loses none of them; earlier windows stay in the retained store.
export const RTT_QUERY_POLICY = 'rtt-updated-since-sync-start/v1'
const WALL = /^\d{4}-\d\d-\d\d \d\d:\d\d$/

const fullDefinitions = () => definitionsFor(AI_VERIFY_SOURCE_IDS.map(sourceId => ({ sourceId })))

// Pure: the definitions one read uses. `backfill` keeps the full labelled read.
export function verificationDefinitions({ window, backfill = false }) {
  if (backfill) return fullDefinitions().map(definition => ({ ...definition, queryPolicy: 'backfill' }))
  const since = newYorkLowerBound(window.start)
  return fullDefinitions().map(definition => ({ ...definition, query: aiVerifyQuery(definition.sourceId, since),
    queryPolicy: RTT_QUERY_POLICY }))
}

// Pure: whether a JQL string is one server-owned RTT query, full or bounded by a well-formed wall time.
export function allowedVerificationQuery(sourceId, jql) {
  if (typeof jql !== 'string') return false
  if (jql === aiVerifyQuery(sourceId)) return true
  const since = updatedSinceOf(jql)
  return since != null && WALL.test(since) && jql === aiVerifyQuery(sourceId, since)
}

// Pure: the New York wall time a bounded RTT query reads from, or null for a full (or foreign) query.
export const updatedSinceOf = jql => typeof jql === 'string' ? / AND updated >= "([^"]*)" ORDER BY created ASC$/.exec(jql)?.[1] ?? null : null
