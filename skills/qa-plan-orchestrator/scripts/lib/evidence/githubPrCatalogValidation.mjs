import { createHash } from 'node:crypto'
import { classifyGithubPullRequest, partitionGithubSearchKeys } from './githubPrEligibility.mjs'
import { deriveGithubMatchedKeys, matchedKeysEqual } from './githubPrKeyProof.mjs'

const DIGEST_PATTERN = /^[0-9a-f]{64}$/
const EXACT_KEY_QUERY_SURFACE = 'pull_request_title_body_commit_branch'
const normalizeKey = (value) => String(value ?? '').replace(/`/g, '').trim().toUpperCase()
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const unique = (values) => [...new Set(values)]

function canonicalJson(value) {
  if (value === null || ['string', 'boolean'].includes(typeof value)) return JSON.stringify(value)
  if (typeof value === 'number') return Number.isFinite(value) ? JSON.stringify(value) : null
  if (Array.isArray(value)) {
    const values = value.map(canonicalJson)
    return values.every((item) => item !== null) ? `[${values.join(',')}]` : null
  }
  if (!isRecord(value)) return null
  const entries = Object.keys(value).sort().map((key) => [key, canonicalJson(value[key])])
  if (entries.some(([, item]) => item === null)) return null
  return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${item}`).join(',')}}`
}

function authoritativeKeyTypes(jiraInventory, matchedKeys = []) {
  const rows = Array.isArray(jiraInventory?.rows) ? jiraInventory.rows : []
  const byKey = new Map(rows.map((row) => [normalizeKey(row?.key), row]).filter(([key]) => key))
  return Object.fromEntries((Array.isArray(matchedKeys) ? matchedKeys : []).map((key) => {
    const row = byKey.get(normalizeKey(key))
    return [key, row?.excluded === true ? '__excluded__' : row?.type]
  }))
}

function isTimestamp(value) {
  return typeof value === 'string' && value.trim() !== '' && Number.isFinite(Date.parse(value))
}

function hasExplicitPort(value) {
  const authority = String(value ?? '').trim().match(/^[a-z][a-z\d+.-]*:\/\/([^/?#]*)/i)?.[1]
  const host = authority?.slice(authority.lastIndexOf('@') + 1)
  return host?.includes(':') === true
}

function isGithubSearchUrl(value, key) {
  try {
    const url = new URL(value)
    const queryValues = url.searchParams.getAll('q')
    const tokens = (queryValues[0] || '').split(/\s+/).map(normalizeKey)
    return url.protocol === 'https:'
      && url.hostname === 'github.com'
      && url.pathname === '/search'
      && url.port === ''
      && !hasExplicitPort(value)
      && url.username === ''
      && url.password === ''
      && queryValues.length === 1
      && tokens.includes(key)
  } catch {
    return false
  }
}

function validateSearchProvenance(row, key, ids, failures) {
  if (row?.query?.surface !== EXACT_KEY_QUERY_SURFACE || row?.query?.value !== key) {
    failures.push(`search ledger row has invalid exact-key query: ${key || 'unknown'}`)
  }
  if (!isGithubSearchUrl(row?.sourceUrl, key)) failures.push(`search ledger row has invalid source URL: ${key || 'unknown'}`)
  if (!isTimestamp(row?.capturedAt)) failures.push(`search ledger row has invalid capture timestamp: ${key || 'unknown'}`)
  if (row?.fetch?.status !== 'complete' || !isTimestamp(row?.fetch?.completedAt)) {
    failures.push(`search ledger row has incomplete fetch record: ${key || 'unknown'}`)
  }
  if (!Number.isSafeInteger(row?.resultCount) || row.resultCount < 0 || row.resultCount !== ids.length) {
    failures.push(`search ledger row result count does not match candidateIds: ${key || 'unknown'}`)
  }
}

function validateSearchLedger(searchLedger, searchableKeys, catalogIds, failures) {
  if (!Array.isArray(searchLedger)) {
    failures.push('search ledger must be an array')
    return
  }
  const keys = searchLedger.map(({ key }) => normalizeKey(key))
  const invalidRows = keys.filter((key) => !key)
  if (invalidRows.length > 0) failures.push('search ledger has missing or invalid key rows')
  const duplicateKeys = unique(keys.filter((key, index) => key && keys.indexOf(key) !== index))
  if (duplicateKeys.length > 0) failures.push(`search ledger has duplicate keys: ${duplicateKeys.join(', ')}`)
  const missing = searchableKeys.filter((key) => !keys.includes(key))
  const unexpected = keys.filter((key) => key && !searchableKeys.includes(key))
  if (missing.length > 0) failures.push(`search ledger missing searchable keys: ${missing.join(', ')}`)
  if (unexpected.length > 0) failures.push(`search ledger has non-searchable keys: ${unique(unexpected).join(', ')}`)
  searchLedger.forEach((row) => {
    if (String(row?.status ?? '').toLowerCase() !== 'complete') failures.push(`search ledger row is incomplete: ${normalizeKey(row?.key) || 'unknown'}`)
    if (!Array.isArray(row?.candidateIds)) {
      failures.push(`search ledger row requires candidateIds: ${normalizeKey(row?.key) || 'unknown'}`)
      return
    }
    const ids = row.candidateIds.map((id) => String(id ?? '').trim())
    if (ids.some((id) => !id)) failures.push(`search ledger row has invalid candidateIds: ${normalizeKey(row?.key) || 'unknown'}`)
    if (unique(ids.filter(Boolean)).length !== ids.filter(Boolean).length) failures.push(`search ledger row has duplicate candidateIds: ${normalizeKey(row?.key) || 'unknown'}`)
    validateSearchProvenance(row, normalizeKey(row?.key), ids, failures)
  })
  const discoveredIds = unique(searchLedger.flatMap((row) => Array.isArray(row?.candidateIds)
    ? row.candidateIds.map((id) => String(id ?? '').trim()).filter(Boolean)
    : []))
  const omitted = discoveredIds.filter((id) => !catalogIds.includes(id))
  const unlisted = catalogIds.filter((id) => !discoveredIds.includes(id))
  if (omitted.length > 0) failures.push(`missing deterministic disposition for discovered candidate PRs: ${omitted.join(', ')}`)
  if (unlisted.length > 0) failures.push(`catalog candidates absent from search ledger: ${unique(unlisted).join(', ')}`)
}

function validateEntry(entry, expectedVisible, jiraInventory, searchLedger, failures) {
  const id = String(entry?.id ?? '').trim()
  if (!id) failures.push('catalog entry requires id')
  const allowedKeys = (jiraInventory?.rows ?? []).map(row => row?.key)
  const proof = deriveGithubMatchedKeys({ candidateId: id, metadata: entry?.metadata, searchLedger, allowedKeys })
  proof.failures.forEach((failure) => failures.push(`catalog entry ${id || 'unknown'} ${failure}`))
  if (!matchedKeysEqual(entry?.matchedKeys, proof.matchedKeys)) {
    failures.push(`catalog entry ${id || 'unknown'} matchedKeys do not equal captured Jira key membership`)
  }
  const keyTypes = authoritativeKeyTypes(jiraInventory, proof.matchedKeys)
  const unknownKeys = proof.matchedKeys.filter((key) => typeof keyTypes[key] !== 'string' || keyTypes[key] === '')
  if (unknownKeys.length > 0) {
    failures.push(`catalog entry ${id || 'unknown'} Jira keys ${unknownKeys.join(', ')} are absent from the authoritative inventory`)
  }
  const candidate = { ...entry, matchedKeys: proof.matchedKeys, keyTypes }
  const classification = classifyGithubPullRequest(candidate)
  if (entry?.disposition !== classification.disposition || entry?.generatorVisible !== classification.generatorVisible) {
    failures.push(`catalog entry ${id || 'unknown'} lacks a deterministic disposition`)
  }
  if (classification.generatorVisible !== expectedVisible) failures.push(`catalog entry ${id || 'unknown'} is in the wrong ledger`)
  const metadataBytes = canonicalJson(entry?.metadata)
  const metadataDigest = metadataBytes === null ? null : createHash('sha256').update(metadataBytes).digest('hex')
  const hasCompleteMetadata = isRecord(entry?.metadata)
    && Object.keys(entry.metadata).length > 0
    && metadataDigest === entry.fetchStatus?.metadataDigest
  const diffDigest = createHash('sha256').update(entry?.diff?.content ?? '').digest('hex')
  const hasCompleteDiff = isRecord(entry?.diff)
    && typeof entry.diff.content === 'string'
    && DIGEST_PATTERN.test(entry.diff.sha256 ?? '')
    && entry.diff.sha256 === diffDigest
    && entry.diff.sha256 === entry.fetchStatus?.diffDigest
  if (!hasCompleteMetadata) {
    failures.push(`catalog entry ${id || 'unknown'} requires complete canonical metadata with a matching digest`)
  }
  if (expectedVisible && !hasCompleteDiff) {
    failures.push(`included catalog entry ${id || 'unknown'} requires complete diff bytes with matching digests`)
  }
}

function validateLedgers(catalog, excludedLedger, jiraInventory, searchLedger, failures) {
  if (!Array.isArray(catalog) || !Array.isArray(excludedLedger)) {
    failures.push('catalog and excluded ledger must be arrays')
    return []
  }
  catalog.forEach((entry) => validateEntry(entry, true, jiraInventory, searchLedger, failures))
  excludedLedger.forEach((entry) => validateEntry(entry, false, jiraInventory, searchLedger, failures))
  const ids = [...catalog, ...excludedLedger].map(({ id }) => String(id ?? '').trim()).filter(Boolean)
  const duplicates = unique(ids.filter((id, index) => ids.indexOf(id) !== index))
  if (duplicates.length > 0) failures.push(`candidate PR has more than one disposition: ${duplicates.join(', ')}`)
  return ids
}

// Pure and authoritative: prose from the capture agent never decides whether
// a capture may be locked. Any unresolved Jira type or incomplete fetch blocks
// the catalog before manifest construction.
export function validateGithubPrCatalog({ jiraInventory = {}, searchLedger, catalog, excludedLedger } = {}) {
  const eligibility = partitionGithubSearchKeys(jiraInventory)
  const failures = []
  if (eligibility.unresolvedKeys.length > 0) failures.push(`unresolved Jira key types: ${eligibility.unresolvedKeys.join(', ')}`)
  const catalogIds = validateLedgers(catalog, excludedLedger, jiraInventory, searchLedger, failures)
  validateSearchLedger(searchLedger, eligibility.searchableKeys, catalogIds, failures)
  return Object.freeze({ ok: failures.length === 0, failures: Object.freeze(failures) })
}
