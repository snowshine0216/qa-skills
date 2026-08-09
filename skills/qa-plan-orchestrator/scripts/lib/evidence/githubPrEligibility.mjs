const DEFECT_TYPES = new Set(['defect', 'bug'])
const SEARCHABLE_TYPES = new Set(['feature', 'story', 'task'])
const DIGEST_PATTERN = /^[0-9a-f]{64}$/

const normalizeKey = (value) => String(value ?? '').replace(/`/g, '').trim().toUpperCase()
const normalizeType = (value) => String(value ?? '').trim().toLowerCase()

const unique = (values) => [...new Set(values)]

function partitionRow(row) {
  const key = normalizeKey(row?.key)
  if (!key) return { unresolved: null }
  if (row?.excluded === true) return { excluded: key }
  const type = normalizeType(row?.type)
  if (SEARCHABLE_TYPES.has(type)) return { searchable: key }
  if (DEFECT_TYPES.has(type)) return { defect: key }
  return { unresolved: key }
}

// Pure: cutoff handling already happened in the Jira inventory. This function
// never examines PR timestamps: `as_of` is a Jira-ticket eligibility rule only.
export function partitionGithubSearchKeys(jiraInventory = {}) {
  const rows = Array.isArray(jiraInventory?.rows) ? jiraInventory.rows : []
  const partitioned = rows.map(partitionRow)
  const searchableKeys = unique(partitioned.flatMap((row) => row.searchable ? [row.searchable] : []))
  const retainedDefectKeys = unique(partitioned.flatMap((row) => row.defect ? [row.defect] : []))
  const excludedKeys = unique(partitioned.flatMap((row) => row.excluded ? [row.excluded] : []))
  const unresolvedKeys = unique(partitioned.flatMap((row, index) => row.unresolved || !normalizeKey(rows[index]?.key)
    ? [row.unresolved || `row:${index + 1}`]
    : []))
  const conflictingKeys = unique([
    ...searchableKeys.filter((key) => retainedDefectKeys.includes(key) || excludedKeys.includes(key)),
    ...retainedDefectKeys.filter((key) => excludedKeys.includes(key)),
  ])
  return Object.freeze({
    searchableKeys: Object.freeze(searchableKeys),
    retainedDefectKeys: Object.freeze(retainedDefectKeys),
    excludedKeys: Object.freeze(excludedKeys),
    unresolvedKeys: Object.freeze(unique([...unresolvedKeys, ...conflictingKeys])),
  })
}

function hasCompleteCapture(fetchStatus) {
  const status = String(fetchStatus?.status ?? fetchStatus ?? '').trim().toLowerCase()
  return status === 'complete'
    && DIGEST_PATTERN.test(fetchStatus?.metadataDigest ?? '')
    && DIGEST_PATTERN.test(fetchStatus?.diffDigest ?? '')
}

function keyTypesFor(matchedKeys, keyTypes) {
  const types = keyTypes && typeof keyTypes === 'object' ? keyTypes : {}
  return matchedKeys.map((key) => normalizeType(types[key] ?? types[normalizeKey(key)]))
}

const excluded = (disposition, reason) => ({ disposition, reason, generatorVisible: false })

// Pure: generator visibility is intentionally narrower than search visibility.
// Open, defect-linked, mixed, incomplete, and closed-unmerged PRs stay in the
// excluded ledger, never in generator-visible evidence.
export function classifyGithubPullRequest({ matchedKeys = [], keyTypes = {}, state, fetchStatus } = {}) {
  const normalizedKeys = unique((Array.isArray(matchedKeys) ? matchedKeys : []).map(normalizeKey).filter(Boolean))
  if (normalizedKeys.length === 0) return excluded('excluded_no_match', 'no eligible Jira key matched the pull request')
  if (!hasCompleteCapture(fetchStatus)) return excluded('excluded_incomplete_fetch', 'metadata or full diff capture is incomplete')

  const types = keyTypesFor(normalizedKeys, keyTypes)
  if (types.some((type) => !SEARCHABLE_TYPES.has(type) && !DEFECT_TYPES.has(type))) {
    return excluded('excluded_unresolved_key_type', 'one or more matched Jira keys have an unresolved type')
  }
  const defectCount = types.filter((type) => DEFECT_TYPES.has(type)).length
  if (defectCount === normalizedKeys.length) return excluded('excluded_defect_key', 'pull request is linked only to Defect or Bug Jira keys')
  if (defectCount > 0) return excluded('excluded_mixed_defect_key', 'pull request has a Defect or Bug Jira key among its matches')

  const normalizedState = String(state ?? '').trim().toLowerCase().replace(/[ _]/g, '-')
  if (normalizedState === 'open') return excluded('open_non_citable', 'open pull request is not citable frozen evidence')
  if (normalizedState === 'closed' || normalizedState === 'closed-unmerged') {
    return excluded('excluded_closed_unmerged', 'closed-unmerged pull request is not product evidence')
  }
  if (normalizedState === 'merged') {
    return { disposition: 'included', reason: 'merged non-defect pull request with complete metadata and diff', generatorVisible: true }
  }
  return excluded('excluded_unresolved_state', 'pull request state is unresolved')
}
