// URL SYNTAX policy for the capability-fetch SSRF guard (ADR 0025 §4), split
// out of capabilityHttpFetch.mjs (Batch 2 decomposition). Pure — no network,
// no DNS. Run identically for the initial request and every redirect hop by
// capabilityHttpFetch.mjs's runFetchChain, which is what makes hop N+1
// exactly as guarded as hop 0.

const IPV4_LITERAL_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/

// Pure: an IPv4-literal or bracketed IPv6-literal hostname. IP literals are
// rejected outright — DNS-name allowlisting has nothing to bind to for a bare
// address, and lookup() would be a no-op identity check that adds nothing.
export function isIpLiteralHostname(hostname) {
  if (hostname.startsWith('[') && hostname.endsWith(']')) return true
  return IPV4_LITERAL_RE.test(hostname)
}

// Pure: does a hostname match a bare-domain suffix (exact host or `*.suffix`).
// Used only for the STRICT-mode redirect-scope allowance (#364): the runner
// works in domain SUFFIXES (`strategy.com`), but the guard's own allowlist is
// EXACT origins, so an allowlisted->allowlisted redirect across the
// strategy.com/microstrategy.com rebrand needs this to be recognized per hop.
export function hostnameMatchesSuffix(hostname, suffixes) {
  const host = String(hostname || '').toLowerCase()
  return (suffixes || []).some((suffix) => {
    const s = String(suffix || '').toLowerCase()
    return Boolean(s) && (host === s || host.endsWith(`.${s}`))
  })
}

// Pure: syntactic validation for one URL, run identically for the initial
// request and every redirect hop. Does NOT touch the network — DNS
// resolution is a separate async step (capabilityDnsPolicy.mjs) so this
// stays synchronous and testable in isolation.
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
