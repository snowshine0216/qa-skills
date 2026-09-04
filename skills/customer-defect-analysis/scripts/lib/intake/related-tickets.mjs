import { isSubstantiveEvidenceValue } from '../causation/evidence-values.mjs'

export function extractNamedIssueKeys(snapshot, { currentKey } = {}) {
  const ignored = normalizeKey(currentKey)
  const keys = collectStrings(descriptionAndComments(snapshot))
    .flatMap(issueKeysIn)
    .filter((key) => key !== ignored)
  return [...new Set(keys)].sort()
}

export function validateRelatedSnapshots({ keys, snapshotsByKey }) {
  const namedKeys = Array.isArray(keys) ? keys : []
  const errors = namedKeys.flatMap((key) => snapshotErrors(key, snapshotsByKey?.[key]))
  return { valid: errors.length === 0, errors }
}

function snapshotErrors(key, snapshot) {
  const matchingKey = isRecord(snapshot)
    && normalizeKey(snapshot.key) === normalizeKey(key)
    && isSubstantiveEvidenceValue(snapshot.key)
  const hasBody = ['descriptionText', 'summary', 'commentsText']
    .some((field) => isSubstantiveEvidenceValue(snapshot?.[field]))
  if (matchingKey && hasBody) return []
  return [`named issue key ${key} requires ticket/related/${key}.json`]
}

function descriptionAndComments(snapshot) {
  return [
    snapshot?.fields?.description,
    snapshot?.issue?.fields?.description,
    snapshot?.description,
    snapshot?.descriptionText,
    snapshot?.fields?.comment,
    snapshot?.issue?.fields?.comment,
    snapshot?.comments,
    snapshot?.commentsText,
    snapshot?.fields?.issuelinks,
    snapshot?.issue?.fields?.issuelinks,
    snapshot?.issuelinks,
  ]
}

function collectStrings(value) {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap(collectStrings)
  if (!isRecord(value)) return []
  return Object.values(value).flatMap(collectStrings)
}

const FALSE_POSITIVE_KEY = /^(?:UTF|ISO|SHA|CVE|COVID|RFC|HD|UHD)-\d+$/

function issueKeysIn(text) {
  return [...text.matchAll(/\b[A-Z]{2,10}-\d+\b/g)]
    .map((match) => match[0])
    .filter((key) => !FALSE_POSITIVE_KEY.test(key))
}

function normalizeKey(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}
