// skills/qa-browser-test/scripts/lib/defect-detection/errorSignal.mjs
// The normalized error-signal shape consumed by the C3 detection logic.
// A live capability adapter (Plan C) maps playwright-cli console/network output into this shape.
//
// ErrorSignal = {
//   channel: 'console' | 'network',
//   level:   'error' | 'warning' | 'info',
//   url:     string,            // request url (network) or source url (console); '' if none
//   status:  number | null,     // HTTP status (network) or null (console)
//   message: string,            // console text or network failure text
//   ts:      number,            // millisecond timestamp / monotonic order
// }

function canonicalUrl(rawUrl) {
  if (!rawUrl) return ''
  let parsed
  try {
    parsed = new URL(rawUrl)
  } catch {
    return rawUrl.trim().replace(/\/+$/, '')
  }
  const params = [...parsed.searchParams.entries()].sort(([a], [b]) => a.localeCompare(b))
  const query = params.map(([k, v]) => `${k}=${v}`).join('&')
  const path = parsed.pathname.replace(/\/+$/, '')
  return `${parsed.origin}${path}${query ? `?${query}` : ''}`
}

function normalizeMessage(message) {
  return (message || '').trim().replace(/\s+/g, ' ').toLowerCase()
}

// Canonical cross-channel identity. When a url+status pair is present it dominates
// (so console and network reports of the same failed request collapse). Otherwise
// fall back to the normalized message (console-only JS exceptions).
export function signalKey(signal) {
  const url = canonicalUrl(signal.url)
  if (url && signal.status != null) {
    return `req:${url}:${signal.status}`
  }
  if (url) return `req:${url}:na`
  return `msg:${normalizeMessage(signal.message)}`
}
