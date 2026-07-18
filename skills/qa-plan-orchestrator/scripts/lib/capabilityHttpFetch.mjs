// SSRF guard for the remote capability-research lane (plan Item 4; ADR 0025
// §4). Remote artifacts are UNTRUSTED data — there is deliberately NO
// cryptographic signing anywhere in this design (ADR 0025 §4 rejects a
// durable signed evidence store as over-engineering for a lane whose only
// forger, the draft-building agent, is tool-less and cannot write files).
// Trust here rests entirely on network-origin validation, not on verifying
// who produced the bytes.
//
// The defect this module exists to prevent: validating only the FIRST URL of
// a request and letting the HTTP runtime follow redirects on its own. A
// server can pass validation on hop 0, then redirect to a metadata endpoint
// or an internal host on hop 1+. `redirect: 'manual'` hands every hop back to
// us, and the SAME validation (scheme, origin, credentials, port, IP-literal,
// resolved-address) runs before EVERY request in the chain — the initial URL
// and every redirect target alike. Nothing here ever trusts the runtime.
//
// Pure predicates first, thin I/O edge last.
import { open, unlink } from 'node:fs/promises'
import { lookup as dnsLookup } from 'node:dns/promises'
import { createHash } from 'node:crypto'

const ALLOWED_CONTENT_TYPE_RE = /^text\/(plain|html|markdown)\s*(;.*)?$/i
const IPV4_LITERAL_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])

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

// Pure: default hostname resolver — dns.promises.lookup with {all:true}, so
// every A/AAAA record is checked, not just the one Node happens to prefer.
// Tests never take this path; they inject a deterministic `lookup`.
const defaultLookup = (hostname) => dnsLookup(hostname, { all: true })

// Pure: an IPv4-literal or bracketed IPv6-literal hostname. IP literals are
// rejected outright — DNS-name allowlisting has nothing to bind to for a bare
// address, and lookup() would be a no-op identity check that adds nothing.
function isIpLiteralHostname(hostname) {
  if (hostname.startsWith('[') && hostname.endsWith(']')) return true
  return IPV4_LITERAL_RE.test(hostname)
}

// Pure: does a hostname match a bare-domain suffix (exact host or `*.suffix`).
// Used only for the STRICT-mode redirect-scope allowance (#364): the runner
// works in domain SUFFIXES (`strategy.com`), but the guard's own allowlist is
// EXACT origins, so an allowlisted->allowlisted redirect across the
// strategy.com/microstrategy.com rebrand needs this to be recognized per hop.
function hostnameMatchesSuffix(hostname, suffixes) {
  const host = String(hostname || '').toLowerCase()
  return (suffixes || []).some((suffix) => {
    const s = String(suffix || '').toLowerCase()
    return Boolean(s) && (host === s || host.endsWith(`.${s}`))
  })
}

// Pure: syntactic validation for one URL, run identically for the initial
// request and every redirect hop. Does NOT touch the network — DNS
// resolution is a separate async step so this stays synchronous and testable
// in isolation.
//
// Step 2 (plan 2026-07-18): `allowAllOrigins` skips ONLY the origin-allowlist
// check for the default-permissive operator lane; scheme/credentials/port/
// IP-literal stay enforced regardless. `allowOriginSuffixes` widens the strict
// origin check to accept `*.suffix` hosts (#364). Passing neither is the
// pre-Step-2 behavior byte-for-byte.
export function validateUrlForFetch(rawUrl, allowOrigins, { allowAllOrigins = false, allowOriginSuffixes = [] } = {}) {
  let parsed
  try {
    parsed = new URL(rawUrl)
  } catch {
    return { ok: false, code: 'CAPABILITY_FETCH_INVALID_URL' }
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, code: 'CAPABILITY_FETCH_SCHEME_DISALLOWED' }
  }
  if (parsed.username !== '' || parsed.password !== '') {
    return { ok: false, code: 'CAPABILITY_FETCH_CREDENTIALS_IN_URL' }
  }
  if (parsed.port !== '') {
    return { ok: false, code: 'CAPABILITY_FETCH_NONSTANDARD_PORT' }
  }
  if (isIpLiteralHostname(parsed.hostname)) {
    return { ok: false, code: 'CAPABILITY_FETCH_IP_LITERAL' }
  }
  if (!allowAllOrigins) {
    const exactOk = Array.isArray(allowOrigins) && allowOrigins.includes(parsed.origin)
    const suffixOk = hostnameMatchesSuffix(parsed.hostname, allowOriginSuffixes)
    if (!exactOk && !suffixOk) {
      return { ok: false, code: 'CAPABILITY_FETCH_ORIGIN_DISALLOWED' }
    }
  }
  return { ok: true, parsedUrl: parsed }
}

// Pure: IPv4 dotted-decimal -> 4 octets, or null if not a valid literal.
function ipv4Octets(address) {
  const m = String(address).match(IPV4_LITERAL_RE)
  if (!m) return null
  const octets = m.slice(1, 5).map(Number)
  return octets.every((o) => o >= 0 && o <= 255) ? octets : null
}

// Pure: RFC1918/RFC6598/loopback/link-local/"this network" IPv4 ranges.
function isPrivateIpv4(octets) {
  const [a, b] = octets
  if (a === 127) return true // 127.0.0.0/8 loopback
  if (a === 10) return true // 10.0.0.0/8
  if (a === 172 && b >= 16 && b <= 31) return true // 172.16.0.0/12
  if (a === 192 && b === 168) return true // 192.168.0.0/16
  if (a === 169 && b === 254) return true // 169.254.0.0/16 link-local
  if (a === 100 && b >= 64 && b <= 127) return true // 100.64.0.0/10 carrier-grade NAT
  if (a === 0) return true // 0.0.0.0/8
  return false
}

// Pure: unique-local (fc00::/7) and link-local (fe80::/10) IPv6 ranges, plus
// ::1 loopback. Checked on the first hextet's numeric value so shorthand
// (`fd12::1`) and expanded forms agree.
function isPrivateIpv6(address) {
  const normalized = String(address).toLowerCase()
  if (normalized === '::1' || normalized === '0:0:0:0:0:0:0:1') return true
  const firstGroup = normalized.split(':')[0]
  const first = parseInt(firstGroup || '0', 16)
  if (Number.isNaN(first)) return false
  if (first >= 0xfc00 && first <= 0xfdff) return true // fc00::/7
  if (first >= 0xfe80 && first <= 0xfebf) return true // fe80::/10
  return false
}

// Pure: does one resolved address fall in a disallowed range.
export function isDisallowedResolvedAddress(address) {
  const octets = ipv4Octets(address)
  if (octets) return isPrivateIpv4(octets)
  return isPrivateIpv6(address)
}

// I/O edge (DNS only): reject if the hostname fails to resolve, or if ANY
// resolved address is private/loopback/link-local — a multi-record answer
// with one public and one internal address is still a rebind risk, so any
// disallowed record fails the whole hostname.
//
// Step 2 (plan 2026-07-18): `allowPrivate` skips the private-address rejection
// for the default-permissive operator lane (corporate split-horizon DNS
// resolves the operator's own public docs host to an RFC1918 address — the
// BCIN-8194 #363 failure). It still fails CLOSED on DNS-unresolved — a host
// that does not resolve is refused whether or not private addresses are
// tolerated. Passing `allowPrivate:false` is the pre-Step-2 behavior.
async function validateResolvedAddress(hostname, lookup, { allowPrivate = false } = {}) {
  let records
  try {
    records = await lookup(hostname)
  } catch {
    return { ok: false, code: 'CAPABILITY_FETCH_DNS_UNRESOLVED' }
  }
  const list = Array.isArray(records) ? records : [records]
  if (list.length === 0) return { ok: false, code: 'CAPABILITY_FETCH_DNS_UNRESOLVED' }
  if (allowPrivate) return { ok: true }
  const disallowed = list.some((r) => isDisallowedResolvedAddress(typeof r === 'string' ? r : r.address))
  if (disallowed) return { ok: false, code: 'CAPABILITY_FETCH_PRIVATE_ADDRESS' }
  return { ok: true }
}

// Pure: text/plain | text/html | text/markdown, charset suffix allowed.
// Missing/unknown content type fails closed — "accept ONLY" means an absent
// header is not a pass.
function isAllowedContentType(contentType) {
  return typeof contentType === 'string' && ALLOWED_CONTENT_TYPE_RE.test(contentType.trim())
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
  if (!isAllowedContentType(contentType)) {
    return rejected('CAPABILITY_FETCH_CONTENT_TYPE_DISALLOWED', hops, { status: response.status, contentType })
  }

  // Fast-path reject on a declared oversize body — skips opening a temp file
  // entirely. Not a substitute for the mid-stream cap: a server can omit or
  // lie about Content-Length, so the loop below is the real enforcement.
  const declaredLength = Number(response.headers.get('content-length') || 0)
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    return rejected('CAPABILITY_FETCH_TOO_LARGE', hops, { status: response.status, contentType })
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
      const location = response.headers.get('location')
      if (!location) return rejected('CAPABILITY_FETCH_REDIRECT_LOCATION_MISSING', hops, { status: response.status })
      let nextUrl
      try {
        nextUrl = new URL(location, currentUrl).toString()
      } catch {
        return rejected('CAPABILITY_FETCH_REDIRECT_LOCATION_INVALID', hops, { status: response.status })
      }
      hops.push({ from: currentUrl, to: nextUrl, status: response.status })
      currentUrl = nextUrl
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
