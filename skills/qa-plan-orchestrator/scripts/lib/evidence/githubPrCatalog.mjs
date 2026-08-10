import { classifyGithubPullRequest, partitionGithubSearchKeys } from './githubPrEligibility.mjs'
import { deriveGithubMatchedKeys } from './githubPrKeyProof.mjs'

const copy = (value) => structuredClone(value ?? {})
const normalizeKey = (value) => String(value ?? '').replace(/`/g, '').trim().toUpperCase()

function authoritativeKeyTypes(jiraInventory, matchedKeys = []) {
  const byKey = new Map((jiraInventory?.rows || [])
    .map((row) => [normalizeKey(row?.key), row])
    .filter(([key]) => key))
  return Object.fromEntries((Array.isArray(matchedKeys) ? matchedKeys : []).map((key) => {
    const row = byKey.get(normalizeKey(key))
    return [key, row?.excluded === true ? '__excluded__' : row?.type]
  }))
}

function catalogRecord(candidate, jiraInventory, searchLedger) {
  const allowedKeys = (jiraInventory?.rows ?? []).map(row => row?.key)
  const matchedKeys = deriveGithubMatchedKeys({
    candidateId: candidate?.id, metadata: candidate?.metadata, searchLedger, allowedKeys,
  }).matchedKeys
  const authoritative = { ...copy(candidate), matchedKeys, keyTypes: authoritativeKeyTypes(jiraInventory, matchedKeys) }
  const classification = classifyGithubPullRequest(authoritative)
  return Object.freeze({ ...authoritative, ...classification })
}

// Pure: retain every non-included candidate in the exclusion ledger so the
// capture cannot silently narrow its change set after an unsuccessful fetch.
export function buildGithubPrCatalog({ jiraInventory = {}, searchLedger = [], candidates = [] } = {}) {
  const eligibility = partitionGithubSearchKeys(jiraInventory)
  const records = candidates.map((candidate) => catalogRecord(candidate, jiraInventory, searchLedger))
  return Object.freeze({
    eligibility,
    searchLedger: Object.freeze(searchLedger.map(copy)),
    catalog: Object.freeze(records.filter(({ generatorVisible }) => generatorVisible)),
    excludedLedger: Object.freeze(records.filter(({ generatorVisible }) => !generatorVisible)),
  })
}
