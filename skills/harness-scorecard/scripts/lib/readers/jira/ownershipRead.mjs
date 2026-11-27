// I/O: issues a roster QA owner owns (cf[QA Owner] in (<accounts>); only yours when the roster is empty), then the
// defects on the owned features created since the cutoff (children by `parent`, plus defects the features link to),
// AI-labelled or not. The owned search reads the QA Owner field so each owned feature keeps its owner.
import { buildOwnership, isDefectType, linkedDefectKeys, NO_OWNERSHIP } from './ownership.mjs'
import { chunk, linkedJql, ownedFields, ownedJql, searchFields } from './query.mjs'
import { mergeSearches, searchAll } from './search.mjs'

const KEYS_PER_QUERY = 40

// Chunk i of the features (as parents) and chunk i of the linked defect keys share one query.
const linkedQueries = (ownership, cutoff) => {
  const parents = chunk([...ownership.features].sort(), KEYS_PER_QUERY)
  const keys = chunk(linkedDefectKeys(ownership), KEYS_PER_QUERY)
  return Array.from({ length: Math.max(parents.length, keys.length) }, (_, i) => linkedJql({ parents: parents[i] ?? [], keys: keys[i] ?? [], cutoff })).filter(Boolean)
}

const sequential = (items, fn) => items.reduce(async (done, item) => [...(await done), await fn(item)], Promise.resolve([]))

export const readOwnership = async (invoke, { ids, cutoff, accounts = [] }) => {
  const jql = ownedJql(ids.qaOwner, accounts)
  if (!jql) return { ownership: NO_OWNERSHIP, linkedIssues: [], searches: [] }
  const owned = await searchAll(invoke, { name: 'owned', jql, fields: ownedFields(ids.qaOwner) })
  if (owned.status === 'error') {
    return { ownership: NO_OWNERSHIP, linkedIssues: [], searches: [{ ...owned, warnings: [{ code: 'SEARCH_FAILED', search: 'owned', error: owned.error }] }] }
  }
  const ownership = buildOwnership(owned.issues, ids.qaOwner)
  const fields = searchFields(ids)
  const linked = mergeSearches('owned-linked', await sequential(linkedQueries(ownership, cutoff), (q) => searchAll(invoke, { name: 'owned-linked', jql: q, fields })))
  const linkedIssues = linked.issues.filter((i) => isDefectType(i?.fields?.issuetype?.name))
  return { ownership, linkedIssues, searches: [owned, linked] }
}
