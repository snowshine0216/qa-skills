// SSRF guard for the remote capability-research lane (ADR 0025 §4 — remote
// artifacts are UNTRUSTED data; there is deliberately no cryptographic
// signing anywhere in this design, only per-hop network-origin validation).
//
// The crux defect this module exists to prevent: validating only the FIRST
// URL of a request and trusting the runtime to follow redirects. A server
// under attacker control can return a 200 to an allowlisted URL on the first
// probe, then redirect a later run to 169.254.169.254 (cloud metadata) or an
// internal host. `redirect: 'manual'` plus a re-validate-every-hop loop is
// the only fix; "disallowed intermediate redirect hop is rejected" below is
// the single most important test in this file.
//
// No live network: fetchImpl and lookup are always injected fakes.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, readdirSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { fetchAllowlistedArtifact } from '../../lib/capability/capabilityHttpFetch.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'cap-http-fetch-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

const artifactPath = () => join(dir, 'artifact.tmp')

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')

// A minimal Response stand-in matching what our module reads: status,
// headers.get(), and a WHATWG-readable body. Real `fetch` returns exactly
// this shape, so the fake is representative, not a shortcut.
const textResponse = ({ status = 200, contentType = 'text/html', body = '', extraHeaders = {} } = {}) => {
  const headerMap = new Headers({ 'content-type': contentType, ...extraHeaders })
  const bytes = new TextEncoder().encode(body)
  return {
    status,
    headers: headerMap,
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(bytes)
        controller.close()
      },
    }),
  }
}

// A response whose body is delivered in several chunks, so a mid-stream byte
// cap has more than one read() to fire on — required to prove we never
// buffer the whole body before checking size.
const chunkedResponse = ({ status = 200, contentType = 'text/plain', chunks = [] } = {}) => ({
  status,
  headers: new Headers({ 'content-type': contentType }),
  body: new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk))
      controller.close()
    },
  }),
})

const redirectResponse = (status, location) => ({
  status,
  headers: new Headers({ location }),
  body: null,
})

// A fetchImpl driven by a plan: `url -> response | 'hang'`. 'hang' never
// resolves except on abort, emulating real fetch's abort contract, so the
// timeout test needs no fake timers.
const scriptedFetch = (plan) => async (url, { signal } = {}) => {
  const entry = plan[url]
  if (entry === undefined) throw new Error(`scriptedFetch: no plan entry for ${url}`)
  if (entry === 'hang') {
    return new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => {
        const err = new Error('The operation was aborted')
        err.name = 'AbortError'
        reject(err)
      })
    })
  }
  return entry
}

// Injected DNS resolver: hostname -> array of {address, family}, matching
// node:dns/promises `lookup(hostname, { all: true })`.
const scriptedLookup = (plan) => async (hostname) => {
  const entry = plan[hostname]
  if (entry === undefined) throw new Error(`scriptedLookup: no plan entry for ${hostname}`)
  return entry
}

const PUBLIC_A = [{ address: '203.0.113.10', family: 4 }]

describe('fetchAllowlistedArtifact — happy path', () => {
  it('accepts an allowlisted https origin, text/html, under the byte cap', async () => {
    const url = 'https://allowed.example/artifact.html'
    const body = '<html>capability article body</html>'
    const fetchImpl = scriptedFetch({ [url]: textResponse({ body }) })
    const lookup = scriptedLookup({ 'allowed.example': PUBLIC_A })
    const temp = artifactPath()

    const result = await fetchAllowlistedArtifact({
      url,
      artifactTemp: temp,
      allowOrigins: ['https://allowed.example'],
      fetchImpl,
      lookup,
    })

    expect(result.ok).toBe(true)
    expect(result.status).toBe(200)
    expect(result.effectiveUrl).toBe(url)
    expect(result.hops).toEqual([])
    expect(result.contentType).toBe('text/html')
    expect(result.bytes).toBe(Buffer.byteLength(body))
    expect(result.sha256).toBe(sha256(Buffer.from(body)))
    expect(result.error).toBeNull()

    const onDisk = readFileSync(temp)
    expect(onDisk.toString('utf8')).toBe(body)
    expect(sha256(onDisk)).toBe(result.sha256)
  })

  it('accepts a charset-suffixed content type and follows an allowlisted redirect', async () => {
    const start = 'https://allowed.example/start'
    const finalUrl = 'https://allowed.example/final'
    const body = 'plain body'
    const fetchImpl = scriptedFetch({
      [start]: redirectResponse(302, finalUrl),
      [finalUrl]: textResponse({ contentType: 'text/plain; charset=utf-8', body }),
    })
    const lookup = scriptedLookup({ 'allowed.example': PUBLIC_A })

    const result = await fetchAllowlistedArtifact({
      url: start,
      artifactTemp: artifactPath(),
      allowOrigins: ['https://allowed.example'],
      fetchImpl,
      lookup,
    })

    expect(result.ok).toBe(true)
    expect(result.effectiveUrl).toBe(finalUrl)
    expect(result.hops).toEqual([{ from: start, to: finalUrl, status: 302 }])
    expect(result.contentType).toBe('text/plain; charset=utf-8')
  })
})

describe('fetchAllowlistedArtifact — redirect-hop validation (the crux)', () => {
  it('rejects a DISALLOWED INTERMEDIATE redirect hop, never fetching it', async () => {
    const start = 'https://allowed.example/start'
    const evil = 'https://evil.example/steal'
    const wouldBeFinal = 'https://allowed.example/final'
    let evilWasFetched = false
    const fetchImpl = async (url, opts) => {
      if (url === evil) evilWasFetched = true
      return scriptedFetch({
        [start]: redirectResponse(302, evil),
        [evil]: redirectResponse(302, wouldBeFinal),
        [wouldBeFinal]: textResponse({ body: 'never reached' }),
      })(url, opts)
    }
    const lookup = scriptedLookup({ 'allowed.example': PUBLIC_A, 'evil.example': PUBLIC_A })

    const result = await fetchAllowlistedArtifact({
      url: start,
      artifactTemp: artifactPath(),
      allowOrigins: ['https://allowed.example'],
      fetchImpl,
      lookup,
    })

    expect(result.ok).toBe(false)
    expect(result.error.code).toBe('CAPABILITY_FETCH_ORIGIN_DISALLOWED')
    // The hop leading TO the disallowed target is recorded for audit...
    expect(result.hops).toEqual([{ from: start, to: evil, status: 302 }])
    // ...but the disallowed host itself is never requested.
    expect(evilWasFetched).toBe(false)
  })

  it('rejects a disallowed FINAL redirect target', async () => {
    const start = 'https://allowed.example/start'
    const evilFinal = 'https://evil.example/payload'
    const fetchImpl = scriptedFetch({
      [start]: redirectResponse(302, evilFinal),
    })
    const lookup = scriptedLookup({ 'allowed.example': PUBLIC_A })

    const result = await fetchAllowlistedArtifact({
      url: start,
      artifactTemp: artifactPath(),
      allowOrigins: ['https://allowed.example'],
      fetchImpl,
      lookup,
    })

    expect(result.ok).toBe(false)
    expect(result.error.code).toBe('CAPABILITY_FETCH_ORIGIN_DISALLOWED')
  })

  it('rejects a redirect resolving (via injected lookup) to a private/loopback address', async () => {
    const start = 'https://allowed.example/start'
    const internal = 'https://internal.allowed.example/metadata'
    const fetchImpl = scriptedFetch({
      [start]: redirectResponse(302, internal),
    })
    const lookup = scriptedLookup({
      'allowed.example': PUBLIC_A,
      'internal.allowed.example': [{ address: '169.254.169.254', family: 4 }],
    })

    const result = await fetchAllowlistedArtifact({
      url: start,
      artifactTemp: artifactPath(),
      allowOrigins: ['https://allowed.example', 'https://internal.allowed.example'],
      fetchImpl,
      lookup,
    })

    expect(result.ok).toBe(false)
    expect(result.error.code).toBe('CAPABILITY_FETCH_PRIVATE_ADDRESS')
  })

  it('exceeds maxRedirects and rejects rather than silently stopping', async () => {
    const hop0 = 'https://allowed.example/0'
    const hop1 = 'https://allowed.example/1'
    const hop2 = 'https://allowed.example/2'
    const fetchImpl = scriptedFetch({
      [hop0]: redirectResponse(302, hop1),
      [hop1]: redirectResponse(302, hop2),
      [hop2]: textResponse({ body: 'unreachable within budget' }),
    })
    const lookup = scriptedLookup({ 'allowed.example': PUBLIC_A })

    const result = await fetchAllowlistedArtifact({
      url: hop0,
      artifactTemp: artifactPath(),
      allowOrigins: ['https://allowed.example'],
      maxRedirects: 1,
      fetchImpl,
      lookup,
    })

    expect(result.ok).toBe(false)
    expect(result.error.code).toBe('CAPABILITY_FETCH_TOO_MANY_REDIRECTS')
    expect(result.hops).toEqual([{ from: hop0, to: hop1, status: 302 }])
  })
})

describe('fetchAllowlistedArtifact — per-request validation', () => {
  it('rejects an IPv4 IP-literal target without ever calling lookup', async () => {
    let lookupCalled = false
    const lookup = async () => { lookupCalled = true; return PUBLIC_A }
    const result = await fetchAllowlistedArtifact({
      url: 'https://127.0.0.1/artifact',
      artifactTemp: artifactPath(),
      allowOrigins: ['https://127.0.0.1'],
      fetchImpl: scriptedFetch({}),
      lookup,
    })
    expect(result.ok).toBe(false)
    expect(result.error.code).toBe('CAPABILITY_FETCH_IP_LITERAL')
    expect(lookupCalled).toBe(false)
  })

  it('rejects an IPv6 IP-literal target', async () => {
    const result = await fetchAllowlistedArtifact({
      url: 'https://[::1]/artifact',
      artifactTemp: artifactPath(),
      allowOrigins: ['https://[::1]'],
      fetchImpl: scriptedFetch({}),
      lookup: scriptedLookup({}),
    })
    expect(result.ok).toBe(false)
    expect(result.error.code).toBe('CAPABILITY_FETCH_IP_LITERAL')
  })

  it('rejects credentials embedded in the URL', async () => {
    const result = await fetchAllowlistedArtifact({
      url: 'https://user:pass@allowed.example/artifact',
      artifactTemp: artifactPath(),
      allowOrigins: ['https://allowed.example'],
      fetchImpl: scriptedFetch({}),
      lookup: scriptedLookup({}),
    })
    expect(result.ok).toBe(false)
    expect(result.error.code).toBe('CAPABILITY_FETCH_CREDENTIALS_IN_URL')
  })

  it('rejects a non-standard port', async () => {
    const result = await fetchAllowlistedArtifact({
      url: 'https://allowed.example:8443/artifact',
      artifactTemp: artifactPath(),
      allowOrigins: ['https://allowed.example:8443'],
      fetchImpl: scriptedFetch({}),
      lookup: scriptedLookup({}),
    })
    expect(result.ok).toBe(false)
    expect(result.error.code).toBe('CAPABILITY_FETCH_NONSTANDARD_PORT')
  })

  it('rejects a disallowed (non-https) scheme', async () => {
    const result = await fetchAllowlistedArtifact({
      url: 'http://allowed.example/artifact',
      artifactTemp: artifactPath(),
      allowOrigins: ['http://allowed.example'],
      fetchImpl: scriptedFetch({}),
      lookup: scriptedLookup({}),
    })
    expect(result.ok).toBe(false)
    expect(result.error.code).toBe('CAPABILITY_FETCH_SCHEME_DISALLOWED')
  })

  it('rejects an origin not present in allowOrigins', async () => {
    const result = await fetchAllowlistedArtifact({
      url: 'https://not-allowed.example/artifact',
      artifactTemp: artifactPath(),
      allowOrigins: ['https://allowed.example'],
      fetchImpl: scriptedFetch({}),
      lookup: scriptedLookup({}),
    })
    expect(result.ok).toBe(false)
    expect(result.error.code).toBe('CAPABILITY_FETCH_ORIGIN_DISALLOWED')
  })
})

describe('fetchAllowlistedArtifact — content type', () => {
  it('rejects a non-text content type', async () => {
    const url = 'https://allowed.example/artifact.bin'
    const fetchImpl = scriptedFetch({
      [url]: textResponse({ contentType: 'application/octet-stream', body: 'binary-ish' }),
    })
    const result = await fetchAllowlistedArtifact({
      url,
      artifactTemp: artifactPath(),
      allowOrigins: ['https://allowed.example'],
      fetchImpl,
      lookup: scriptedLookup({ 'allowed.example': PUBLIC_A }),
    })
    expect(result.ok).toBe(false)
    expect(result.error.code).toBe('CAPABILITY_FETCH_CONTENT_TYPE_DISALLOWED')
  })

  it('accepts text/markdown', async () => {
    const url = 'https://allowed.example/artifact.md'
    const body = '# heading\n\nbody'
    const fetchImpl = scriptedFetch({ [url]: textResponse({ contentType: 'text/markdown', body }) })
    const result = await fetchAllowlistedArtifact({
      url,
      artifactTemp: artifactPath(),
      allowOrigins: ['https://allowed.example'],
      fetchImpl,
      lookup: scriptedLookup({ 'allowed.example': PUBLIC_A }),
    })
    expect(result.ok).toBe(true)
    expect(result.contentType).toBe('text/markdown')
  })
})

describe('fetchAllowlistedArtifact — timeout', () => {
  it('rejects when the request exceeds timeoutMs', async () => {
    const url = 'https://allowed.example/slow'
    const fetchImpl = scriptedFetch({ [url]: 'hang' })
    const result = await fetchAllowlistedArtifact({
      url,
      artifactTemp: artifactPath(),
      allowOrigins: ['https://allowed.example'],
      timeoutMs: 25,
      fetchImpl,
      lookup: scriptedLookup({ 'allowed.example': PUBLIC_A }),
    })
    expect(result.ok).toBe(false)
    expect(result.error.code).toBe('CAPABILITY_FETCH_TIMEOUT')
  }, 2000)
})

describe('fetchAllowlistedArtifact — byte cap', () => {
  it('aborts mid-stream on overflow without buffering the whole body first', async () => {
    const url = 'https://allowed.example/big'
    // 3 chunks of 5 bytes = 15 bytes total, cap = 10: must trip after chunk 2.
    const fetchImpl = scriptedFetch({
      [url]: chunkedResponse({ chunks: ['12345', '67890', 'abcde'] }),
    })
    const result = await fetchAllowlistedArtifact({
      url,
      artifactTemp: artifactPath(),
      allowOrigins: ['https://allowed.example'],
      maxBytes: 10,
      fetchImpl,
      lookup: scriptedLookup({ 'allowed.example': PUBLIC_A }),
    })
    expect(result.ok).toBe(false)
    expect(result.error.code).toBe('CAPABILITY_FETCH_TOO_LARGE')
  })

  it('rejects via the content-length fast path before writing any bytes', async () => {
    const url = 'https://allowed.example/declared-big'
    const fetchImpl = scriptedFetch({
      [url]: textResponse({ body: 'short body', extraHeaders: { 'content-length': '999999' } }),
    })
    const temp = artifactPath()
    const result = await fetchAllowlistedArtifact({
      url,
      artifactTemp: temp,
      allowOrigins: ['https://allowed.example'],
      maxBytes: 10,
      fetchImpl,
      lookup: scriptedLookup({ 'allowed.example': PUBLIC_A }),
    })
    expect(result.ok).toBe(false)
    expect(result.error.code).toBe('CAPABILITY_FETCH_TOO_LARGE')
    expect(existsSync(temp)).toBe(false)
  })
})

// Step 2 (plan 2026-07-18): the operator lane runs default-permissive. The
// guard gains two opt-in relaxations — allowAllOrigins (skip the origin
// allowlist) and allowPrivate (skip the private-address rejection) — plus an
// allowOriginSuffixes option that lets the runner permit allowlisted->
// allowlisted redirects across the strategy.com/microstrategy.com rebrand in
// STRICT mode (#364). Every existing test above passes none of these, so their
// behavior is byte-for-byte unchanged; the guard's core predicates
// (scheme/creds/port/IP-literal/private-address/exact-origin) are untouched.
describe('fetchAllowlistedArtifact — flag-gated origin/private relaxations (Step 2)', () => {
  it('permissive (allowAllOrigins+allowPrivate) fetches a host that resolves to a PRIVATE address', async () => {
    const url = 'https://docs.internal.example/history_list_subscription.htm'
    const body = '<html>history list subscription docs</html>'
    const fetchImpl = scriptedFetch({ [url]: textResponse({ body }) })
    // Corporate split-horizon DNS resolves a public docs host to an RFC1918
    // address — the exact BCIN-8194 field failure. Permissive mode fetches it.
    const lookup = scriptedLookup({ 'docs.internal.example': [{ address: '10.12.0.7', family: 4 }] })

    const result = await fetchAllowlistedArtifact({
      url,
      artifactTemp: artifactPath(),
      allowOrigins: [],
      allowAllOrigins: true,
      allowPrivate: true,
      fetchImpl,
      lookup,
    })

    expect(result.ok).toBe(true)
    expect(result.status).toBe(200)
    expect(result.bytes).toBe(Buffer.byteLength(body))
  })

  it('STRICT (default flags) still rejects the same private-resolving host', async () => {
    const url = 'https://docs.internal.example/x'
    const fetchImpl = scriptedFetch({ [url]: textResponse({ body: 'never streamed' }) })
    const lookup = scriptedLookup({ 'docs.internal.example': [{ address: '10.12.0.7', family: 4 }] })

    const result = await fetchAllowlistedArtifact({
      url,
      artifactTemp: artifactPath(),
      allowOrigins: ['https://docs.internal.example'],
      fetchImpl,
      lookup,
    })

    expect(result.ok).toBe(false)
    expect(result.error.code).toBe('CAPABILITY_FETCH_PRIVATE_ADDRESS')
  })

  it('permissive still fails CLOSED on a DNS-unresolved host (allowPrivate is not allow-anything)', async () => {
    const url = 'https://nx.example/x'
    const fetchImpl = scriptedFetch({ [url]: textResponse({ body: 'x' }) })
    const lookup = async () => { throw new Error('ENOTFOUND') }
    const result = await fetchAllowlistedArtifact({
      url, artifactTemp: artifactPath(), allowOrigins: [], allowAllOrigins: true, allowPrivate: true, fetchImpl, lookup,
    })
    expect(result.ok).toBe(false)
    expect(result.error.code).toBe('CAPABILITY_FETCH_DNS_UNRESOLVED')
  })

  it('permissive still rejects a non-https scheme and an IP-literal (only the origin/private checks relax)', async () => {
    const httpResult = await fetchAllowlistedArtifact({
      url: 'http://anything.example/x', artifactTemp: artifactPath(),
      allowOrigins: [], allowAllOrigins: true, allowPrivate: true,
      fetchImpl: scriptedFetch({}), lookup: scriptedLookup({}),
    })
    expect(httpResult.error.code).toBe('CAPABILITY_FETCH_SCHEME_DISALLOWED')

    const ipResult = await fetchAllowlistedArtifact({
      url: 'https://10.0.0.5/x', artifactTemp: artifactPath(),
      allowOrigins: [], allowAllOrigins: true, allowPrivate: true,
      fetchImpl: scriptedFetch({}), lookup: scriptedLookup({}),
    })
    expect(ipResult.error.code).toBe('CAPABILITY_FETCH_IP_LITERAL')
  })

  it('#364: allowOriginSuffixes permits an allowlisted->allowlisted cross-origin redirect (rebrand)', async () => {
    const start = 'https://docs.microstrategy.com/webhistorylist'
    const rebranded = 'https://www.strategy.com/producthelp/webhistorylist'
    const body = 'rebranded docs body'
    const fetchImpl = scriptedFetch({
      [start]: redirectResponse(301, rebranded),
      [rebranded]: textResponse({ body }),
    })
    const lookup = scriptedLookup({
      'docs.microstrategy.com': PUBLIC_A,
      'www.strategy.com': PUBLIC_A,
    })

    const result = await fetchAllowlistedArtifact({
      url: start,
      artifactTemp: artifactPath(),
      allowOrigins: [],
      allowOriginSuffixes: ['strategy.com', 'microstrategy.com'],
      fetchImpl,
      lookup,
    })

    expect(result.ok).toBe(true)
    expect(result.effectiveUrl).toBe(rebranded)
  })

  it('WITHOUT allowOriginSuffixes, the same cross-origin redirect is refused (proves the mechanism)', async () => {
    const start = 'https://docs.microstrategy.com/webhistorylist'
    const rebranded = 'https://www.strategy.com/producthelp/webhistorylist'
    const fetchImpl = scriptedFetch({
      [start]: redirectResponse(301, rebranded),
      [rebranded]: textResponse({ body: 'unreached' }),
    })
    const lookup = scriptedLookup({ 'docs.microstrategy.com': PUBLIC_A, 'www.strategy.com': PUBLIC_A })

    const result = await fetchAllowlistedArtifact({
      url: start,
      artifactTemp: artifactPath(),
      allowOrigins: ['https://docs.microstrategy.com'], // only the start origin
      fetchImpl,
      lookup,
    })

    expect(result.ok).toBe(false)
    expect(result.error.code).toBe('CAPABILITY_FETCH_ORIGIN_DISALLOWED')
  })
})

describe('fetchAllowlistedArtifact — trust-boundary pins', () => {
  it('never mixes redirect metadata into the artifact bytes', async () => {
    const start = 'https://allowed.example/start'
    const mid = 'https://allowed.example/mid'
    const finalUrl = 'https://allowed.example/final'
    const body = 'only-the-final-body'
    const fetchImpl = scriptedFetch({
      [start]: redirectResponse(302, mid),
      [mid]: redirectResponse(301, finalUrl),
      [finalUrl]: textResponse({ body }),
    })
    const temp = artifactPath()
    const result = await fetchAllowlistedArtifact({
      url: start,
      artifactTemp: temp,
      allowOrigins: ['https://allowed.example'],
      fetchImpl,
      lookup: scriptedLookup({ 'allowed.example': PUBLIC_A }),
    })

    expect(result.ok).toBe(true)
    expect(result.hops.length).toBe(2)

    const onDisk = readFileSync(temp, 'utf8')
    expect(onDisk).toBe(body)
    // The hop list (URLs, statuses) must never leak into the artifact bytes.
    expect(onDisk).not.toContain(start)
    expect(onDisk).not.toContain(mid)
    expect(onDisk).not.toContain('302')
    expect(onDisk).not.toContain('301')
  })

  it('cleans up the temp file on every rejection path, leaving no residue', async () => {
    const scenarios = [
      async () => fetchAllowlistedArtifact({
        url: 'https://not-allowed.example/x',
        artifactTemp: artifactPath(),
        allowOrigins: ['https://allowed.example'],
        fetchImpl: scriptedFetch({}),
        lookup: scriptedLookup({}),
      }),
      async () => fetchAllowlistedArtifact({
        url: 'https://allowed.example/octet',
        artifactTemp: artifactPath(),
        allowOrigins: ['https://allowed.example'],
        fetchImpl: scriptedFetch({
          'https://allowed.example/octet': textResponse({ contentType: 'application/octet-stream', body: 'x' }),
        }),
        lookup: scriptedLookup({ 'allowed.example': PUBLIC_A }),
      }),
      async () => fetchAllowlistedArtifact({
        url: 'https://allowed.example/overflow',
        artifactTemp: artifactPath(),
        allowOrigins: ['https://allowed.example'],
        maxBytes: 3,
        fetchImpl: scriptedFetch({
          'https://allowed.example/overflow': chunkedResponse({ chunks: ['abcd', 'efgh'] }),
        }),
        lookup: scriptedLookup({ 'allowed.example': PUBLIC_A }),
      }),
      async () => fetchAllowlistedArtifact({
        url: 'https://allowed.example/slow',
        artifactTemp: artifactPath(),
        allowOrigins: ['https://allowed.example'],
        timeoutMs: 25,
        fetchImpl: scriptedFetch({ 'https://allowed.example/slow': 'hang' }),
        lookup: scriptedLookup({ 'allowed.example': PUBLIC_A }),
      }),
    ]

    for (const run of scenarios) {
      const result = await run()
      expect(result.ok).toBe(false)
    }
    expect(readdirSync(dir)).toEqual([])
  }, 2000)
})
