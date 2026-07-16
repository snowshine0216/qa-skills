// Native-fetch HTTP policy edge for the Confluence read client (spec §6,
// plan Task 7): ≤2 retries on 429/5xx honoring Retry-After (capped 10s),
// ≤5 same-origin-tracked redirects that drop Authorization cross-origin, and
// a 60s timeout composed with any caller-supplied AbortSignal. Never axios.
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])
const MAX_RETRY_AFTER_SECONDS = 10

function isRetryableStatus(status) {
  return status === 429 || (status >= 500 && status < 600)
}

function sameOrigin(a, b) {
  try {
    return new URL(a).origin === new URL(b).origin
  } catch {
    return false
  }
}

// I2 (adversarial review): a redirect-cap-exceeded error used to embed the
// raw `Location` header verbatim. An attachment-download redirect chain
// commonly bounces through an auth proxy to a signed blob-storage URL whose
// query string carries a transient access token — that raw header then flows
// uncaught into manifest.failures[].message (published to disk in
// `_fetch.json`), violating spec §11 ("never prints... attachment download
// URLs containing transient tokens"). `read-client.mjs` already has its own
// `redactUrl` for this same reason; it is not imported here (that module
// imports THIS one, so importing back would create a cycle) — this is the
// identical strip-the-query-string logic, resolved against `base` so a
// relative Location header (legal per RFC 7231) redacts correctly too.
function redactLocation(location, base) {
  try {
    const parsed = new URL(location, base)
    return `${parsed.origin}${parsed.pathname}`
  } catch {
    return '[redacted]'
  }
}

// Pure: Retry-After is seconds or an HTTP-date; cap at 10s and floor at 0.
function parseRetryAfterSeconds(headerValue) {
  if (!headerValue) return 0
  const asSeconds = Number(headerValue)
  if (!Number.isNaN(asSeconds)) return Math.min(MAX_RETRY_AFTER_SECONDS, Math.max(0, asSeconds))
  const asDate = Date.parse(headerValue)
  if (Number.isNaN(asDate)) return 0
  return Math.min(MAX_RETRY_AFTER_SECONDS, Math.max(0, (asDate - Date.now()) / 1000))
}

function dropAuthCrossOrigin(headers, fromUrl, toUrl) {
  if (sameOrigin(fromUrl, toUrl)) return headers
  const next = new Headers(headers)
  next.delete('authorization')
  return next
}

async function followRedirects({ url, headers, signal, fetchImpl, maxRedirects }) {
  let currentUrl = url
  let currentHeaders = headers
  for (let redirectCount = 0; ; redirectCount += 1) {
    const response = await fetchImpl(currentUrl, { headers: currentHeaders, signal, redirect: 'manual' })
    if (!REDIRECT_STATUSES.has(response.status)) return response
    const location = response.headers.get('location')
    if (!location) return response
    if (redirectCount >= maxRedirects) {
      throw new Error(`fetchWithPolicy: exceeded ${maxRedirects} redirects (last Location: ${redactLocation(location, currentUrl)})`)
    }
    const nextUrl = new URL(location, currentUrl).toString()
    currentHeaders = dropAuthCrossOrigin(currentHeaders, currentUrl, nextUrl)
    currentUrl = nextUrl
  }
}

// Composes the caller's signal (if any) with an internal timeout so either
// can abort the in-flight request; cleanup() clears the timer/listener.
function composeSignal(callerSignal, timeoutMs) {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(new Error(`fetchWithPolicy: timed out after ${timeoutMs}ms`)), timeoutMs)
  const onAbort = () => controller.abort(callerSignal.reason)
  if (callerSignal) {
    if (callerSignal.aborted) controller.abort(callerSignal.reason)
    else callerSignal.addEventListener('abort', onAbort, { once: true })
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timeoutId)
      if (callerSignal) callerSignal.removeEventListener('abort', onAbort)
    },
  }
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export async function fetchWithPolicy(url, options = {}) {
  const {
    headers = {},
    signal: callerSignal,
    maxRedirects = 5,
    timeoutMs = 60_000,
    maxRetries = 2,
    fetchImpl = fetch,
    sleepImpl = defaultSleep,
  } = options

  const { signal, cleanup } = composeSignal(callerSignal, timeoutMs)
  const initialHeaders = new Headers(headers)
  try {
    for (let attempt = 0; ; attempt += 1) {
      const response = await followRedirects({ url, headers: initialHeaders, signal, fetchImpl, maxRedirects })
      if (!isRetryableStatus(response.status) || attempt >= maxRetries) return response
      await sleepImpl(parseRetryAfterSeconds(response.headers.get('retry-after')) * 1000)
    }
  } finally {
    cleanup()
  }
}
