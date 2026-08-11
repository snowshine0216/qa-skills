const JIRA_KEY_PATTERN = /\b[A-Z][A-Z0-9]+-[0-9]+\b/gi
const SHA_PATTERN = /^[0-9a-f]{40}$/i

const normalizeKey = (value) => String(value ?? '').replace(/`/g, '').trim().toUpperCase()
const uniqueSorted = (values) => [...new Set(values)].sort()
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

function keysFromText(value) {
  return [...String(value ?? '').matchAll(JIRA_KEY_PATTERN)].map(([key]) => normalizeKey(key))
}

function validateCommit(commit, index, failures) {
  if (!isRecord(commit) || !SHA_PATTERN.test(commit.oid ?? '') || typeof commit.message !== 'string') {
    failures.push(`metadata commits[${index}] requires a full oid and message`)
  }
}

function validateLinkedComment(comment, index, failures) {
  if (!isRecord(comment) || typeof comment.key !== 'string' || typeof comment.body !== 'string') {
    failures.push(`metadata linkedJiraComments[${index}] requires key and body`)
  }
}

function validateMetadata(metadata) {
  const failures = []
  if (!isRecord(metadata)) return ['canonical captured metadata is required']
  for (const field of ['repository', 'url', 'title', 'body', 'headRefName', 'baseRefName']) {
    if (typeof metadata[field] !== 'string' || (field !== 'body' && metadata[field].trim() === '')) {
      failures.push(`metadata ${field} is required`)
    }
  }
  if (!Number.isSafeInteger(metadata.number) || metadata.number <= 0) failures.push('metadata number is required')
  if (!Array.isArray(metadata.commits)) failures.push('metadata commits must be an array')
  else metadata.commits.forEach((commit, index) => validateCommit(commit, index, failures))
  if (!Array.isArray(metadata.linkedJiraComments)) failures.push('metadata linkedJiraComments must be an array')
  else metadata.linkedJiraComments.forEach((comment, index) => validateLinkedComment(comment, index, failures))
  return failures
}

function metadataProofTexts(metadata) {
  if (!isRecord(metadata)) return []
  return [
    metadata.title, metadata.body, metadata.headRefName, metadata.baseRefName,
    ...(Array.isArray(metadata.commits) ? metadata.commits.flatMap((commit) => [commit?.message]) : []),
    ...(Array.isArray(metadata.linkedJiraComments)
      ? metadata.linkedJiraComments.flatMap((comment) => [comment?.key, comment?.body])
      : []),
  ]
}

function searchMemberships(searchLedger, candidateId) {
  if (!Array.isArray(searchLedger)) return []
  return searchLedger.flatMap((row) => Array.isArray(row?.candidateIds)
    && row.candidateIds.map(String).includes(String(candidateId))
    ? [normalizeKey(row?.key)]
    : [])
}

export function deriveGithubMatchedKeys({ candidateId, metadata, searchLedger, allowedKeys } = {}) {
  const failures = validateMetadata(metadata)
  const allowed = Array.isArray(allowedKeys) ? new Set(allowedKeys.map(normalizeKey)) : null
  const metadataKeys = metadataProofTexts(metadata).flatMap(keysFromText).filter(key => !allowed || allowed.has(key))
  const matchedKeys = uniqueSorted([...searchMemberships(searchLedger, candidateId), ...metadataKeys].filter(Boolean))
  return Object.freeze({ failures: Object.freeze(failures), matchedKeys: Object.freeze(matchedKeys) })
}

export function matchedKeysEqual(left, right) {
  const normalized = (values) => uniqueSorted((Array.isArray(values) ? values : []).map(normalizeKey).filter(Boolean))
  return JSON.stringify(normalized(left)) === JSON.stringify(normalized(right))
}
