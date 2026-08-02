export const isCredentialKey = (key) => (
  /^(password|passwd|pass|secret|token|access_token|refresh_token|client_secret)$/i.test(key)
  || /^QA_(?:LANE_\d+|LIBRARY_[A-Z0-9_]+)_PASS$/i.test(key)
)

const populated = (value) => value !== undefined && value !== null && String(value).trim() !== ''

export function redactCredentialFields(value) {
  if (Array.isArray(value)) return value.map(redactCredentialFields)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !isCredentialKey(key))
    .map(([key, child]) => [key, redactCredentialFields(child)]))
}

export function credentialKeyPaths(value, prefix = '') {
  if (Array.isArray(value)) {
    return value.flatMap((child, index) => credentialKeyPaths(child, `${prefix}[${index}]`))
  }
  if (!value || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([key, child]) => {
    const path = prefix ? `${prefix}.${key}` : key
    return isCredentialKey(key) && populated(child) ? [path] : credentialKeyPaths(child, path)
  })
}

export function credentialValues(value) {
  if (Array.isArray(value)) return value.flatMap(credentialValues)
  if (!value || typeof value !== 'object') return []
  return [...new Set(Object.entries(value).flatMap(([key, child]) => (
    isCredentialKey(key) && populated(child) ? [String(child)] : credentialValues(child)
  )))]
}

const jsonFindings = (text) => {
  try {
    return credentialKeyPaths(JSON.parse(text))
  } catch {
    return ['unreadable-json']
  }
}

const jsonlFindings = (text) => text.split(/\r?\n/).flatMap((line, index) => {
  if (!line.trim()) return []
  return jsonFindings(line).map((finding) => `line ${index + 1}:${finding}`)
})

const scalarValues = (value) => {
  if (Array.isArray(value)) return value.flatMap(scalarValues)
  if (value && typeof value === 'object') return Object.values(value).flatMap(scalarValues)
  return value === undefined || value === null ? [] : [String(value)]
}

const parsedScalarValues = (text, format) => {
  try {
    if (format === 'json') return scalarValues(JSON.parse(text))
    if (format === 'jsonl') return text.split(/\r?\n/).filter((line) => line.trim()).flatMap((line) => scalarValues(JSON.parse(line)))
  } catch {
    return []
  }
  return []
}

const textCredentialAssignments = (text) => [...text.matchAll(
  /^\s*(password|passwd|pass|secret|token|access_token|refresh_token|client_secret|QA_(?:LANE_\d+|LIBRARY_[A-Z0-9_]+)_PASS)\s*[:=]\s*\S+/gim,
)].map((match) => `text:${match[1]}`)

export function credentialFindingsInText(bytes, { format = 'text', secretValues = [] } = {}) {
  const text = String(bytes)
  const structural = format === 'json' ? jsonFindings(text)
    : format === 'jsonl' ? jsonlFindings(text) : textCredentialAssignments(text)
  const secrets = new Set(secretValues.map(String).filter((value) => value.trim()))
  const serializedMatch = format === 'text' && [...secrets].some((value) => text.includes(value))
  const parsedMatch = parsedScalarValues(text, format).some((value) => secrets.has(value))
  const fingerprint = serializedMatch || parsedMatch ? ['runtime-secret-value'] : []
  return [...new Set([...structural, ...fingerprint])]
}

export function credentialPathsInJson(bytes) {
  try {
    return credentialKeyPaths(JSON.parse(String(bytes)))
  } catch {
    return []
  }
}
