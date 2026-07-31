const NON_JIRA_PREFIXES = new Set(['AC', 'TC'])
const KEY_WITH_CONTEXT = /(^|[^A-Z0-9])([A-Z][A-Z0-9]{1,9}-\d+)\b/gi

const normalizeKey = (value) => String(value || '').trim().toUpperCase()

function isJiraKeyCandidate(key, featureId) {
  const [prefix] = key.split('-')
  return key !== normalizeKey(featureId) && !NON_JIRA_PREFIXES.has(prefix)
}

export function extractExplicitJiraKeys(requestText, { featureId = '' } = {}) {
  const found = []
  for (const match of String(requestText || '').matchAll(KEY_WITH_CONTEXT)) {
    const key = normalizeKey(match[2])
    if (isJiraKeyCandidate(key, featureId)) found.push(key)
  }
  return [...new Set(found)]
}
