const credentialKey = (key) => (
  /^(password|passwd|pass|secret|token|access_token|refresh_token|client_secret)$/i.test(key)
  || /^QA_(?:LANE_\d+|LIBRARY_[A-Z0-9_]+)_PASS$/i.test(key)
)

const populated = (value) => value !== undefined && value !== null && String(value).trim() !== ''

export function redactCredentialFields(value) {
  if (Array.isArray(value)) return value.map(redactCredentialFields)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !credentialKey(key))
    .map(([key, child]) => [key, redactCredentialFields(child)]))
}

export function credentialKeyPaths(value, prefix = '') {
  if (Array.isArray(value)) {
    return value.flatMap((child, index) => credentialKeyPaths(child, `${prefix}[${index}]`))
  }
  if (!value || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([key, child]) => {
    const path = prefix ? `${prefix}.${key}` : key
    return credentialKey(key) && populated(child) ? [path] : credentialKeyPaths(child, path)
  })
}

export function credentialPathsInJson(bytes) {
  try {
    return credentialKeyPaths(JSON.parse(String(bytes)))
  } catch {
    return []
  }
}
