// Batch 2 decomposition (capabilityHttpFetch.mjs, 352 lines -> split;
// streamToArtifact was 53 lines, over the 50-line function limit). The
// redirect + byte-budget policy extracted verbatim: which content types are
// acceptable, the declared-Content-Length fast-path rejection, which HTTP
// statuses mean "follow a redirect", and how to resolve a redirect's
// Location header against the current URL. Pure — no network, no streaming.
// The mid-stream per-chunk byte cap and the actual fetch/redirect loop stay
// in capabilityHttpFetch.mjs (genuine I/O), unchanged and still exercised end
// to end by capabilityHttpFetch.test.mjs.
import { describe, it, expect } from 'vitest'
import { REDIRECT_STATUSES, isAllowedContentType, checkResponseBudget, resolveRedirectLocation } from '../../lib/capability/capabilityFetchBudgetPolicy.mjs'

describe('isAllowedContentType', () => {
  it.each([
    ['text/plain', true],
    ['text/html', true],
    ['text/markdown', true],
    ['text/html; charset=utf-8', true],
    ['application/octet-stream', false],
    ['application/json', false],
    [undefined, false],
    ['', false],
  ])('%s -> %s', (contentType, expected) => {
    expect(isAllowedContentType(contentType)).toBe(expected)
  })
})

describe('checkResponseBudget — content-type + declared-length precheck', () => {
  it('rejects a disallowed content type', () => {
    expect(checkResponseBudget({ contentType: 'application/octet-stream', declaredLength: 0, maxBytes: 100 })).toEqual({
      ok: false, code: 'CAPABILITY_FETCH_CONTENT_TYPE_DISALLOWED',
    })
  })

  it('rejects a declared Content-Length over the byte cap, content-type checked first', () => {
    expect(checkResponseBudget({ contentType: 'text/html', declaredLength: 999_999, maxBytes: 100 })).toEqual({
      ok: false, code: 'CAPABILITY_FETCH_TOO_LARGE',
    })
  })

  it('accepts an allowed content type under the declared-length cap', () => {
    expect(checkResponseBudget({ contentType: 'text/plain', declaredLength: 10, maxBytes: 100 })).toEqual({ ok: true })
  })

  it('accepts when Content-Length is absent/non-finite (mid-stream cap is the real enforcement)', () => {
    expect(checkResponseBudget({ contentType: 'text/plain', declaredLength: NaN, maxBytes: 100 })).toEqual({ ok: true })
  })
})

describe('REDIRECT_STATUSES', () => {
  it('contains exactly the standard redirect statuses', () => {
    expect([...REDIRECT_STATUSES].sort()).toEqual([301, 302, 303, 307, 308])
  })
})

describe('resolveRedirectLocation', () => {
  it('rejects a missing Location header', () => {
    expect(resolveRedirectLocation(null, 'https://allowed.example/start')).toEqual({
      ok: false, code: 'CAPABILITY_FETCH_REDIRECT_LOCATION_MISSING',
    })
  })

  it('rejects an unparseable Location header', () => {
    expect(resolveRedirectLocation('https://[not-valid', 'https://allowed.example/start')).toEqual({
      ok: false, code: 'CAPABILITY_FETCH_REDIRECT_LOCATION_INVALID',
    })
  })

  it('resolves an absolute Location header', () => {
    const result = resolveRedirectLocation('https://allowed.example/next', 'https://allowed.example/start')
    expect(result).toEqual({ ok: true, url: 'https://allowed.example/next' })
  })

  it('resolves a relative Location header against the current URL', () => {
    const result = resolveRedirectLocation('/next', 'https://allowed.example/start')
    expect(result).toEqual({ ok: true, url: 'https://allowed.example/next' })
  })
})
