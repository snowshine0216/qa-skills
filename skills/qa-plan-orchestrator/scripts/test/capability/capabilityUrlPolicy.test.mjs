// Batch 2 decomposition (capabilityHttpFetch.mjs, 352 lines -> split). URL
// SYNTAX policy extracted verbatim from capabilityHttpFetch.mjs: scheme,
// credentials, port, IP-literal, and origin-allowlist (exact + suffix)
// checks, run identically for the initial request and every redirect hop.
// This is pure — no network, no DNS — so it is characterized directly here
// through the new leaf module's own public export surface, independent of
// the higher-level fetchAllowlistedArtifact integration coverage in
// capabilityHttpFetch.test.mjs (which continues to exercise this logic
// end-to-end and is left unchanged).
import { describe, it, expect } from 'vitest'
import { validateUrlForFetch } from '../../lib/capability/capabilityUrlPolicy.mjs'

describe('validateUrlForFetch — per-hop syntax policy', () => {
  it('rejects an unparseable URL', () => {
    expect(validateUrlForFetch('not a url', [])).toEqual({ ok: false, code: 'CAPABILITY_FETCH_INVALID_URL' })
  })

  it('rejects a non-https scheme', () => {
    expect(validateUrlForFetch('http://allowed.example/x', ['http://allowed.example'])).toEqual({
      ok: false, code: 'CAPABILITY_FETCH_SCHEME_DISALLOWED',
    })
  })

  it('rejects credentials embedded in the URL', () => {
    const result = validateUrlForFetch('https://user:pass@allowed.example/x', ['https://allowed.example'])
    expect(result).toEqual({ ok: false, code: 'CAPABILITY_FETCH_CREDENTIALS_IN_URL' })
  })

  it('rejects a non-standard port', () => {
    const result = validateUrlForFetch('https://allowed.example:8443/x', ['https://allowed.example:8443'])
    expect(result).toEqual({ ok: false, code: 'CAPABILITY_FETCH_NONSTANDARD_PORT' })
  })

  it('rejects an IPv4 IP-literal hostname', () => {
    const result = validateUrlForFetch('https://127.0.0.1/x', ['https://127.0.0.1'])
    expect(result).toEqual({ ok: false, code: 'CAPABILITY_FETCH_IP_LITERAL' })
  })

  it('rejects a bracketed IPv6 IP-literal hostname', () => {
    const result = validateUrlForFetch('https://[::1]/x', ['https://[::1]'])
    expect(result).toEqual({ ok: false, code: 'CAPABILITY_FETCH_IP_LITERAL' })
  })

  it('rejects an origin absent from the exact allowlist when allowAllOrigins is not set', () => {
    const result = validateUrlForFetch('https://not-allowed.example/x', ['https://allowed.example'])
    expect(result).toEqual({ ok: false, code: 'CAPABILITY_FETCH_ORIGIN_DISALLOWED' })
  })

  it('accepts an exact-origin allowlist match and returns the parsed URL', () => {
    const result = validateUrlForFetch('https://allowed.example/x', ['https://allowed.example'])
    expect(result.ok).toBe(true)
    expect(result.parsedUrl).toBeInstanceOf(URL)
  })

  it('#364: accepts a suffix-allowlisted host via allowOriginSuffixes even when absent from the exact list', () => {
    const result = validateUrlForFetch('https://www2.microstrategy.com/x', [], { allowOriginSuffixes: ['microstrategy.com'] })
    expect(result.ok).toBe(true)
  })

  it('rejects a lookalike domain that merely shares a suffix substring', () => {
    const result = validateUrlForFetch('https://notmicrostrategy.com/x', [], { allowOriginSuffixes: ['microstrategy.com'] })
    expect(result).toEqual({ ok: false, code: 'CAPABILITY_FETCH_ORIGIN_DISALLOWED' })
  })

  it('allowAllOrigins skips the origin check but still enforces scheme/creds/port/IP-literal', () => {
    expect(validateUrlForFetch('https://anything.example/x', [], { allowAllOrigins: true }).ok).toBe(true)
    expect(validateUrlForFetch('http://anything.example/x', [], { allowAllOrigins: true })).toEqual({
      ok: false, code: 'CAPABILITY_FETCH_SCHEME_DISALLOWED',
    })
  })
})
