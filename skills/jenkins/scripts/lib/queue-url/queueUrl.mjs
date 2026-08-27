// Pure: this POST's Location header is the queue identity. Missing → null.
export function queueUrlFromLocation(location, baseUrl) {
  if (location == null) return null
  const value = String(location).trim()
  if (!value) return null
  const base = String(baseUrl ?? '').endsWith('/') ? baseUrl : `${baseUrl}/`
  try {
    return new URL(value, base).href
  } catch {
    return null
  }
}
