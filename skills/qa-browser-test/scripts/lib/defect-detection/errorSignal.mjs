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

export const ERROR_SIGNAL_CHANNELS = Object.freeze(['console', 'network'])
const LEVELS = Object.freeze(['error', 'warning', 'info'])

/**
 * Pure: coerce ONE hand-authored candidate (an executor's JSON) into an ErrorSignal,
 * or null when it is not one.
 *
 * This is the validator the RESULT CONTRACT is written against, so the shape a prompt
 * asks for and the shape the C3 detection logic consumes cannot drift: everything
 * `normalizeCapture` emits passes through it unchanged.
 *
 * Two rejections, and both are about IDENTITY rather than tidiness. An unknown
 * `channel` is refused rather than defaulted, because the channel is the one fact the
 * whole candidate exists to record — guessing it would make the record a lie of exactly
 * the kind `errors[].code = "OTHER"` already tells. An entry with neither url nor
 * message is refused because `signalKey` would key every such entry to the same empty
 * message, collapsing unrelated failures into one.
 *
 * Everything else is FILLED, not refused: a missing level, ts or status is an executor
 * omission, and dropping a real 404 over a missing `ts` would lose the finding.
 */
export function coerceErrorSignal(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  if (!ERROR_SIGNAL_CHANNELS.includes(raw.channel)) return null
  const url = typeof raw.url === 'string' ? raw.url.trim() : ''
  const message = typeof raw.message === 'string' ? raw.message.trim() : ''
  if (!url && !message) return null
  return {
    channel: raw.channel,
    level: LEVELS.includes(raw.level) ? raw.level : 'error',
    url,
    status: Number.isFinite(raw.status) ? raw.status : null,
    message,
    ts: Number.isFinite(raw.ts) ? raw.ts : 0,
  }
}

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
