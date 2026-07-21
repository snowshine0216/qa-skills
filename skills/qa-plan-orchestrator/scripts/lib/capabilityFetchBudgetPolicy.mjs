// REDIRECT + BYTE-BUDGET policy for the capability-fetch SSRF guard (ADR 0025
// §4), split out of capabilityHttpFetch.mjs (Batch 2 decomposition). Pure —
// no network, no streaming. capabilityHttpFetch.mjs's runFetchChain uses
// REDIRECT_STATUSES + resolveRedirectLocation to decide whether/where to
// follow a redirect; its streamToArtifact uses checkResponseBudget as the
// fast-path precheck before opening the artifact temp file. The mid-stream
// per-chunk byte cap stays in capabilityHttpFetch.mjs — it is genuine I/O
// (reads from the response body reader as it goes), not a policy decision.

const ALLOWED_CONTENT_TYPE_RE = /^text\/(plain|html|markdown)\s*(;.*)?$/i

export const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])

// Pure: text/plain | text/html | text/markdown, charset suffix allowed.
// Missing/unknown content type fails closed — "accept ONLY" means an absent
// header is not a pass.
export function isAllowedContentType(contentType) {
  return typeof contentType === 'string' && ALLOWED_CONTENT_TYPE_RE.test(contentType.trim())
}

// Pure: the fast-path precheck run before a response body is ever streamed —
// content type first (an early, cheap rejection), then a declared
// Content-Length over the byte cap. Not a substitute for the mid-stream cap:
// a server can omit or lie about Content-Length, so the caller's streaming
// loop is the real enforcement; this only skips opening a temp file for an
// already-obvious rejection.
export function checkResponseBudget({ contentType, declaredLength, maxBytes }) {
  if (!isAllowedContentType(contentType)) {
    return { ok: false, code: 'CAPABILITY_FETCH_CONTENT_TYPE_DISALLOWED' }
  }
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    return { ok: false, code: 'CAPABILITY_FETCH_TOO_LARGE' }
  }
  return { ok: true }
}

// Pure: resolves a redirect response's Location header against the current
// URL — missing header and unparseable header are distinguished, since they
// are different operator-facing diagnoses (a server that omits Location
// entirely vs. one that sends garbage).
export function resolveRedirectLocation(location, currentUrl) {
  if (!location) return { ok: false, code: 'CAPABILITY_FETCH_REDIRECT_LOCATION_MISSING' }
  try {
    return { ok: true, url: new URL(location, currentUrl).toString() }
  } catch {
    return { ok: false, code: 'CAPABILITY_FETCH_REDIRECT_LOCATION_INVALID' }
  }
}
