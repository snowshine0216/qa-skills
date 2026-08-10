const freeze = value => Object.freeze(structuredClone(value))
const fail = message => { throw new Error(`CAMPAIGN_CAPTURE: Jira catalog ${message}`) }
const keys = issues => issues.map(issue => issue?.key)
const sameKeys = (left, right) => [...left].sort().join(',') === [...right].sort().join(',')
const closure = ({ root_key: rootKey, edges }) => {
  if (typeof rootKey !== 'string' || !rootKey || !Array.isArray(edges)) fail('requires a root-bound tree and edge ledger')
  const pending = [rootKey]
  const found = new Set()
  while (pending.length) {
    const key = pending.pop()
    if (found.has(key)) continue
    found.add(key)
    for (const edge of edges.filter(row => row?.parent_key === key)) {
      if (typeof edge.child_key !== 'string' || !edge.child_key) fail('contains an invalid tree edge')
      pending.push(edge.child_key)
    }
  }
  if (edges.some(edge => !found.has(edge?.parent_key))) fail('contains an unreachable tree edge')
  return [...found].sort()
}

const validateSourcePartition = ({ payload, expected, sourceContract }) => {
  const partition = payload?.source_partition
  if (!partition || partition.as_of !== sourceContract?.as_of || !Array.isArray(partition.rows) || !Array.isArray(partition.included_keys) || !Array.isArray(partition.excluded_keys) || !Array.isArray(partition.unresolved_keys)) fail('requires an as-of-bound source-owned included/excluded/unresolved partition')
  const cutoff = parseAsOf(sourceContract?.as_of)
  if (!cutoff.ok) fail('requires a valid authoritative as-of cutoff')
  const rowKeys = partition.rows.map(row => row?.key)
  if (!sameKeys(rowKeys, expected) || new Set(rowKeys).size !== rowKeys.length) fail('partition does not classify every expected issue exactly once')
  const included = new Set(partition.included_keys)
  const excluded = new Set(partition.excluded_keys)
  const unresolved = new Set(partition.unresolved_keys)
  if ([...included, ...excluded, ...unresolved].some(key => !expected.includes(key))) fail('partition contains a foreign issue key')
  if ([...included].some(key => excluded.has(key) || unresolved.has(key)) || [...excluded].some(key => unresolved.has(key))) fail('partition keys overlap')
  if (!sameKeys([...included, ...excluded, ...unresolved], expected)) fail('partition omits an expected issue key')
  const members = payload.issues.map(issue => ({ key: issue.key, type: issue?.fields?.issuetype?.name ?? null, created: issue?.fields?.created ?? null }))
  const classified = classifyTreeByCutoff({ members, cutoff, featureId: sourceContract.jira.root_key })
  const computed = { rows: classified.rows, included_keys: classified.rows.map(row => row.key).filter(key => !classified.excluded.some(row => row.key === key) && !classified.unresolved.includes(key)), excluded_keys: classified.excluded.map(row => row.key), unresolved_keys: classified.unresolved }
  if (JSON.stringify(partition.rows) !== JSON.stringify(computed.rows) || !sameKeys(partition.included_keys, computed.included_keys) || !sameKeys(partition.excluded_keys, computed.excluded_keys) || !sameKeys(partition.unresolved_keys, computed.unresolved_keys)) fail('partition does not match the authoritative cutoff classification')
}

export const renderJiraCatalog = (payload, sourceContract = {}) => {
  if (!payload || payload.truncated === true || payload?.pagination?.complete !== true || !Array.isArray(payload?.pagination?.page_ledger) || payload.pagination.page_ledger.length === 0 || payload.pagination.page_ledger.some(page => page?.status !== 'terminal')) fail('must have a complete terminal page ledger and be non-truncated')
  if (!Array.isArray(payload.issues) || payload.issues.length === 0) fail('requires issues and expected issue keys')
  const issueKeys = keys(payload.issues)
  const rootKey = sourceContract?.jira?.root_key
  if (typeof rootKey !== 'string' || !rootKey || payload?.tree?.root_key !== rootKey) fail('does not match the authoritative Jira root')
  const expected = closure(payload.tree)
  if (payload.issues.some(issue => !Object.hasOwn(issue, 'fields') || !Object.hasOwn(issue.fields ?? {}, 'description') || issue.description_complete !== true)) fail('description evidence must be complete for every issue')
  if (payload.issues.some(issue => !Array.isArray(issue.comments) || issue.comments_complete !== true || issue.comments_truncated === true || issue.comment_pagination?.complete !== true || !Array.isArray(issue.comment_pagination?.page_ledger) || issue.comment_pagination.page_ledger.length === 0 || issue.comment_pagination.page_ledger.some(page => page?.status !== 'terminal'))) fail('comments must be complete and non-truncated')
  if (new Set(issueKeys).size !== issueKeys.length || [...issueKeys].sort().join(',') !== expected.join(',')) fail('does not contain every expected issue exactly once')
  validateSourcePartition({ payload, expected, sourceContract })
  return freeze({ ...payload, issues: [...payload.issues].map(issue => ({ ...issue, comments: issue.comments ?? [] })).sort((left, right) => left.key.localeCompare(right.key)), expected_issue_keys: expected })
}
import { classifyTreeByCutoff, parseAsOf } from '../../evidence/backtestCutoff.mjs'
