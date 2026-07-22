// SSRF guard for the remote capability-research lane (plan Item 4; ADR 0025
// §4). Remote artifacts are UNTRUSTED data — there is deliberately NO
// cryptographic signing anywhere in this design (ADR 0025 §4 rejects a
// durable signed evidence store as over-engineering). Trust rests entirely
// on network-origin validation, not on verifying who produced the bytes.
//
// The defect this module exists to prevent: validating only the FIRST URL of
// a request and letting the HTTP runtime follow redirects on its own. A
// server can pass validation on hop 0, then redirect to a metadata endpoint
// or an internal host on hop 1+. `redirect: 'manual'` hands every hop back to
// us, and the SAME validation (syntax policy + DNS/private-address policy,
// both extracted to their own modules — see capabilityUrlPolicy.mjs /
// capabilityDnsPolicy.mjs) runs before EVERY request in the chain. Nothing
// here ever trusts the runtime.
import { open, unlink } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { validateUrlForFetch } from './capabilityUrlPolicy.mjs'
import { defaultLookup, isDisallowedResolvedAddress, validateResolvedAddress } from './capabilityDnsPolicy.mjs'
import { REDIRECT_STATUSES, checkResponseBudget, resolveRedirectLocation } from './capabilityFetchBudgetPolicy.mjs'

// Compatibility facade (Batch 2 decomposition): re-exported so every
// existing import path keeps working — facade removal is Batch 9.
export { validateUrlForFetch, isDisallowedResolvedAddress }

const ERROR_MESSAGES = {
  CAPABILITY_FETCH_INVALID_URL: 'URL could not be parsed',
  CAPABILITY_FETCH_SCHEME_DISALLOWED: 'only https: URLs may be fetched',
  CAPABILITY_FETCH_ORIGIN_DISALLOWED: 'origin is not in the configured allowlist',
  CAPABILITY_FETCH_CREDENTIALS_IN_URL: 'URLs carrying a username/password are rejected',
  CAPABILITY_FETCH_NONSTANDARD_PORT: 'non-standard ports are rejected',
  CAPABILITY_FETCH_IP_LITERAL: 'IP-literal hosts are rejected — DNS names only',
  CAPABILITY_FETCH_DNS_UNRESOLVED: 'hostname did not resolve to any address',
  CAPABILITY_FETCH_PRIVATE_ADDRESS: 'hostname resolved to a private/loopback/link-local address',
  CAPABILITY_FETCH_TOO_MANY_REDIRECTS: 'exceeded the configured redirect budget',
  CAPABILITY_FETCH_REDIRECT_LOCATION_MISSING: 'redirect response carried no Location header',
  CAPABILITY_FETCH_REDIRECT_LOCATION_INVALID: 'redirect Location header did not parse as a URL',
  CAPABILITY_FETCH_CONTENT_TYPE_DISALLOWED: 'response content type is not text/plain, text/html, or text/markdown',
  CAPABILITY_FETCH_TIMEOUT: 'request exceeded the configured timeout',
  CAPABILITY_FETCH_TOO_LARGE: 'response body exceeded the configured byte cap',
  CAPABILITY_FETCH_HTTP_ERROR: 'terminal response was not a 2xx status',
  CAPABILITY_FETCH_NETWORK_ERROR: 'the underlying transport failed',
}

const requireArg = (value, name) => {
  if (value === undefined || value === null || value === '') {
    throw new Error(`fetchAllowlistedArtifact: "${name}" is required`)
  }
}

function isAbortError(err) {
  return Boolean(err) && (err.name === 'AbortError' || err.code === 'ABORT_ERR')
}

// Pure: the shared shape for every rejection. No response bytes are ever
// attached to a rejection — hops (redirect audit trail) and error are the
// only two ways a caller learns why.
function rejected(code, hops, extra = {}) {
  return {
    ok: false,
    status: extra.status ?? null,
    effectiveUrl: null,
    hops,
    bytes: 0,
    sha256: null,
    contentType: extra.contentType ?? null,
    error: { code, message: ERROR_MESSAGES[code] || code },
  }
}

// Internal control-flow signal — never exported. Lets the streaming loop
// unwind through the same cleanup path as a real thrown error without
// pretending an expected byte-cap trip is a programmer error.
class OverflowSignal extends Error {}

// I/O edge: stream the terminal response into `artifactTemp` with a hard
// byte cap enforced PER CHUNK, never after buffering the full body. The file
// is opened with the exclusive-create flag ('wx') so a caller-supplied temp
// path is never silently overwritten, and is unlinked on every failure path
// so no partial artifact survives a rejection.
async function streamToArtifact({ response, hops, artifactTemp, maxBytes, effectiveUrl }) {
  const contentType = response.headers.get('content-type')
  const declaredLength = Number(response.headers.get('content-length') || 0)
  const precheck = checkResponseBudget({ contentType, declaredLength, maxBytes })
  if (!precheck.ok) {
    return rejected(precheck.code, hops, { status: response.status, contentType })
  }

  const fileHandle = await open(artifactTemp, 'wx')
  const hash = createHash('sha256')
  let bytes = 0
  try {
    const reader = response.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > maxBytes) {
        await reader.cancel().catch(() => {})
        throw new OverflowSignal()
      }
      hash.update(value)
      await fileHandle.write(value)
    }
    await fileHandle.sync()
  } catch (err) {
    await fileHandle.close().catch(() => {})
    await unlink(artifactTemp).catch(() => {})
    if (err instanceof OverflowSignal) {
      return rejected('CAPABILITY_FETCH_TOO_LARGE', hops, { status: response.status, contentType })
    }
    if (isAbortError(err)) return rejected('CAPABILITY_FETCH_TIMEOUT', hops)
    throw err
  }
  await fileHandle.close()

  return {
    ok: true,
    status: response.status,
    effectiveUrl,
    hops,
    bytes,
    sha256: hash.digest('hex'),
    contentType,
    error: null,
  }
}

// I/O edge: the per-hop request loop. Every iteration re-validates the URL
// (syntax) and its resolved address (DNS) before requesting it — this is
// what makes hop N+1 exactly as guarded as hop 0.
async function runFetchChain({ url, artifactTemp, allowOrigins, allowAllOrigins, allowOriginSuffixes, allowPrivate, maxRedirects, maxBytes, fetchImpl, lookup, signal }) {
  let currentUrl = url
  const hops = []

  for (;;) {
    const syntax = validateUrlForFetch(currentUrl, allowOrigins, { allowAllOrigins, allowOriginSuffixes })
    if (!syntax.ok) return rejected(syntax.code, hops)

    const address = await validateResolvedAddress(syntax.parsedUrl.hostname, lookup, { allowPrivate })
    if (!address.ok) return rejected(address.code, hops)

    let response
    try {
      response = await fetchImpl(currentUrl, { redirect: 'manual', signal })
    } catch (err) {
      if (isAbortError(err)) return rejected('CAPABILITY_FETCH_TIMEOUT', hops)
      return rejected('CAPABILITY_FETCH_NETWORK_ERROR', hops)
    }

    if (REDIRECT_STATUSES.has(response.status)) {
      if (hops.length >= maxRedirects) return rejected('CAPABILITY_FETCH_TOO_MANY_REDIRECTS', hops)
      const redirect = resolveRedirectLocation(response.headers.get('location'), currentUrl)
      if (!redirect.ok) return rejected(redirect.code, hops, { status: response.status })
      hops.push({ from: currentUrl, to: redirect.url, status: response.status })
      currentUrl = redirect.url
      continue
    }

    if (response.status < 200 || response.status >= 300) {
      return rejected('CAPABILITY_FETCH_HTTP_ERROR', hops, { status: response.status })
    }

    return streamToArtifact({ response, hops, artifactTemp, maxBytes, effectiveUrl: currentUrl })
  }
}

// I/O edge: fetch one allowlisted artifact end to end. Native `fetch` with
// `redirect: 'manual'` so every hop is validated by US, never by the
// runtime — see the module header for why that is the whole point.
export async function fetchAllowlistedArtifact({
  url,
  artifactTemp,
  allowOrigins,
  allowAllOrigins = false,
  allowOriginSuffixes = [],
  allowPrivate = false,
  maxRedirects = 5,
  timeoutMs = 30_000,
  maxBytes = 5_242_880,
  fetchImpl = fetch,
  lookup = defaultLookup,
}) {
  requireArg(url, 'url')
  requireArg(artifactTemp, 'artifactTemp')
  if (!Array.isArray(allowOrigins)) {
    throw new Error('fetchAllowlistedArtifact: "allowOrigins" must be an array')
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await runFetchChain({
      url, artifactTemp, allowOrigins, allowAllOrigins, allowOriginSuffixes, allowPrivate,
      maxRedirects, maxBytes, fetchImpl, lookup, signal: controller.signal,
    })
  } finally {
    clearTimeout(timer)
  }
}
