import { gridSearchTerms } from '../../../../strategy-object-inventory/scripts/lib/gridLayout.mjs'

const INVENTORY_MISS_REASON = 'No inventory candidate satisfies every declared type, keyword, capability, and feature criterion'
const DEFAULT_QUERY_LIMIT = 20
const INVENTORY_QUERY_KEYS = ['command', 'envId', 'terms', 'type', 'feature', 'limit']

function tokens(value = '') {
  const text = typeof value === 'string' ? value : ''
  return text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
}

function sameTokens(left, right) {
  return left.length === right.length && left.every((token, index) => token === right[index])
}

function queryTermsMatchCriteria(inventoryQuery, criteria) {
  if (inventoryQuery === undefined) return true
  if (!canonicalQueryInput(inventoryQuery)) return false
  return sameTokens(tokens(criteria.keywords), inventoryQuery.terms.flatMap(tokens))
    && inventoryQuery.type === (criteria.type ?? null)
    && inventoryQuery.feature === expectedFeature(criteria)
}

function isText(value) {
  return typeof value === 'string' && value === value.trim() && value.length > 0
}

function isTextList(value) {
  return Array.isArray(value) && value.length > 0 && value.every(isText)
}

function isStringArray(value) {
  return Array.isArray(value) && value.every(isText)
}

function isEvidenceLocator(value) {
  return typeof value === 'string' && /^(?:analysis|inhouse|ticket|requirements|src|tests|diff|console|network)\/[\w./-]+$/.test(value)
}

function hasOnlyKeys(value, keys) {
  return Object.keys(value).length === keys.length && Object.keys(value).every((key) => keys.includes(key))
}

function expectedFeature(criteria) {
  return criteria.requiredFeatures?.length === 1 ? criteria.requiredFeatures[0] : null
}

function isAdequacyRationale(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
    && hasOnlyKeys(value, ['statement', 'evidence'])
    && isText(value.statement) && value.statement.length >= 24
    && isTextList(value.evidence) && value.evidence.every(isEvidenceLocator)
}

function canonicalQueryInput(inventoryQuery) {
  return Boolean(inventoryQuery) && typeof inventoryQuery === 'object' && !Array.isArray(inventoryQuery)
    && hasOnlyKeys(inventoryQuery, INVENTORY_QUERY_KEYS)
    && inventoryQuery.command === 'strategy-object-inventory query'
    && isText(inventoryQuery.envId)
    && isTextList(inventoryQuery.terms)
    && (inventoryQuery.type === null || isText(inventoryQuery.type))
    && (inventoryQuery.feature === null || isText(inventoryQuery.feature))
    && inventoryQuery.limit === DEFAULT_QUERY_LIMIT
}

function isCriteria(criteria) {
  if (!criteria || typeof criteria !== 'object' || Array.isArray(criteria)) return false
  const entries = Object.entries(criteria)
  if (entries.length === 0) return false
  const rules = {
    type: isText,
    keywords: isText,
    requiredCapabilities: isStringArray,
    requiredFeatures: isStringArray,
  }
  return entries.every(([key, value]) => rules[key]?.(value) ?? false)
}

function isCandidate(candidate) {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return false
  return isText(candidate.name)
    && isText(candidate.object_type)
    && (candidate.folder_path === undefined || isText(candidate.folder_path))
    && (candidate.capabilities === undefined || isStringArray(candidate.capabilities))
    && (candidate.feature_tags === undefined || isStringArray(candidate.feature_tags))
}

function hasAll(values, required) {
  const actual = new Set(values.flatMap(tokens))
  return required.flatMap(tokens).every((value) => actual.has(value))
}

function candidateSupports(candidate, criteria) {
  // Same corpus the inventory query ranks over, including a recorded grid layout's unit names and kinds.
  const searchable = [candidate.name, candidate.folder_path, ...(candidate.capabilities ?? []), ...(candidate.feature_tags ?? []), ...gridSearchTerms(candidate.grid)]
  return (!criteria.type || candidate.object_type === criteria.type)
    && hasAll(searchable, tokens(criteria.keywords))
    && hasAll(candidate.capabilities ?? [], criteria.requiredCapabilities ?? [])
    && hasAll(candidate.feature_tags ?? [], criteria.requiredFeatures ?? [])
}

function invalidSelection({ candidates, criteria, reason, envId, inventoryQuery }) {
  return {
    outcome: 'invalid', criteria, candidates, selected: null, noMatchReason: reason,
    ...(envId === undefined ? {} : { envId }),
    ...(inventoryQuery === undefined ? {} : { inventoryQuery }),
  }
}

function canonicalQuery(selection) {
  const { envId, inventoryQuery, criteria } = selection ?? {}
  if (!isText(envId) || !inventoryQuery || typeof inventoryQuery !== 'object' || Array.isArray(inventoryQuery)) return false
  return canonicalQueryInput(inventoryQuery)
    && inventoryQuery.envId === envId
    && isCriteria(criteria)
    && queryTermsMatchCriteria(inventoryQuery, criteria)
}

export function buildObjectSelection({ candidates, criteria, envId, inventoryQuery, adequacyRationale } = {}) {
  if (!Array.isArray(candidates) || !candidates.every(isCandidate)) {
    return invalidSelection({ candidates, criteria, envId, inventoryQuery, reason: 'Inventory result must be an array of valid inventory candidates' })
  }
  if (!isCriteria(criteria)) {
    return invalidSelection({ candidates, criteria, envId, inventoryQuery, reason: 'Inventory criteria must use declared canonical values' })
  }
  if (!queryTermsMatchCriteria(inventoryQuery, criteria)) {
    return invalidSelection({ candidates, criteria, envId, inventoryQuery, reason: 'Inventory query inputs must exactly match normalized criteria and the default result limit' })
  }
  if (adequacyRationale !== undefined && !isAdequacyRationale(adequacyRationale)) {
    return invalidSelection({ candidates, criteria, envId, inventoryQuery, reason: 'Selected object adequacyRationale must be substantive and evidence-backed' })
  }
  const selectionFields = { criteria, candidates, ...(envId === undefined ? {} : { envId }), ...(inventoryQuery === undefined ? {} : { inventoryQuery }) }
  const selected = candidates.find((candidate) => candidateSupports(candidate, criteria)) ?? null
  if (selected) return { outcome: 'selected', ...selectionFields, selected, noMatchReason: null, ...(adequacyRationale === undefined ? {} : { adequacyRationale }) }
  if (adequacyRationale !== undefined) {
    return invalidSelection({ candidates, criteria, envId, inventoryQuery, reason: 'adequacyRationale is only valid for a selected inventory object' })
  }
  return { outcome: 'no-match', ...selectionFields, selected: null, noMatchReason: INVENTORY_MISS_REASON }
}

export function hasAdequacyRationale(value) {
  return isAdequacyRationale(value)
}

export function canCreateObject(selection) {
  return selection?.outcome === 'no-match'
    && selection.selected === null
    && selection.noMatchReason === INVENTORY_MISS_REASON
    && Array.isArray(selection.candidates)
    && selection.candidates.every(isCandidate)
    && canonicalQuery(selection)
}
