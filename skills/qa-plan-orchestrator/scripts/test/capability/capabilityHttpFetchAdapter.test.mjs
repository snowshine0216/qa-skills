// Batch 2 decomposition (capabilityFetchRunner.mjs, 555 lines -> split;
// runHttpAdapters was 75 lines, over the 50-line function limit). Bounded,
// allowlisted HTTP hydration of Tavily-discovered URLs, extracted verbatim.
// Sequential by construction: once either cap (fetch count or accepted
// bytes) trips, the loop simply never starts another iteration.
//
// No live network: fetchImpl/lookup are always injected fakes. Already
// characterized indirectly through capabilityFetchRunner.test.mjs's "HTTP
// hydration cap and allowlist wiring" suite (drives this same code through
// runCapabilityFetch, unchanged and still passing); this file adds direct
// coverage through the new module's own public export surface.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runHttpAdapters } from '../../lib/capability/capabilityHttpFetchAdapter.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'http-adapter-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

function makeClock() {
  let n = 0
  return () => `2026-07-16T00:00:${String(n++).padStart(2, '0')}.000Z`
}
function makeAttemptIdSequence() {
  let n = 0
  return () => `att-${++n}`
}
const okFetch = (body = 'x', contentType = 'text/plain') => async () => ({
  status: 200,
  headers: new Headers({ 'content-type': contentType }),
  body: new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(body)); c.close() } }),
})
const publicLookup = async () => [{ address: '203.0.113.10', family: 4 }]

const baseArgs = () => ({
  allowOrigins: ['strategy.com'],
  allowAllOrigins: false,
  lookup: publicLookup,
  fetchRoot: dir,
  now: makeClock(),
  nextAttemptId: makeAttemptIdSequence(),
  maxHttpFetches: 10,
  maxHttpTotalBytes: 50 * 1024 * 1024,
})

describe('runHttpAdapters', () => {
  it('sorts + dedupes candidate URLs, then filters to the allowlist', async () => {
    const fetchedUrls = []
    const fetchImpl = async (url) => { fetchedUrls.push(url); return okFetch()() }
    const urls = [
      'https://community.strategy.com/b',
      'https://community.strategy.com/a',
      'https://evil.example/x',
      'https://community.strategy.com/a',
    ]
    const attempts = await runHttpAdapters({ ...baseArgs(), urls, fetchImpl })
    expect(fetchedUrls).toEqual(['https://community.strategy.com/a', 'https://community.strategy.com/b'])
    expect(attempts).toHaveLength(2)
    expect(attempts.every((a) => a.status === 'ok' && a.tool === 'http-fetch' && a.argv[0] === 'native-fetch')).toBe(true)
  })

  it('caps at maxHttpFetches even with more allowlisted URLs available', async () => {
    const urls = Array.from({ length: 15 }, (_, i) => `https://community.strategy.com/p${i}`)
    const attempts = await runHttpAdapters({ ...baseArgs(), urls, fetchImpl: okFetch(), maxHttpFetches: 10 })
    expect(attempts).toHaveLength(10)
  })

  it('stops issuing new fetches once the accepted-bytes cap is hit', async () => {
    const urls = Array.from({ length: 4 }, (_, i) => `https://community.strategy.com/p${i}`)
    const attempts = await runHttpAdapters({ ...baseArgs(), urls, fetchImpl: okFetch('x'.repeat(30)), maxHttpTotalBytes: 45 })
    expect(attempts.length).toBeLessThan(4)
    expect(attempts.length).toBeGreaterThanOrEqual(1)
  })

  it('never fetches a non-allowlisted domain', async () => {
    let called = false
    const fetchImpl = async () => { called = true; throw new Error('must never be called') }
    const attempts = await runHttpAdapters({ ...baseArgs(), urls: ['https://evil.example/x'], fetchImpl })
    expect(called).toBe(false)
    expect(attempts).toHaveLength(0)
  })

  it('allowAllOrigins skips the pre-filter (permissive lane)', async () => {
    const attempts = await runHttpAdapters({
      ...baseArgs(), allowAllOrigins: true, urls: ['https://anything.example/x'], fetchImpl: okFetch(),
    })
    expect(attempts).toHaveLength(1)
    expect(attempts[0].status).toBe('ok')
  })

  it('records a structured error attempt (code + http_status) on a guard refusal, never a bare "error"', async () => {
    const fetchImpl = async () => ({
      status: 200,
      headers: new Headers({ 'content-type': 'application/octet-stream' }),
      body: new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('bin')); c.close() } }),
    })
    const attempts = await runHttpAdapters({ ...baseArgs(), urls: ['https://community.strategy.com/x'], fetchImpl })
    expect(attempts).toHaveLength(1)
    expect(attempts[0].status).toBe('error')
    expect(attempts[0].reason).toBe('CAPABILITY_FETCH_CONTENT_TYPE_DISALLOWED')
    expect(attempts[0].exit_code).toBeNull()
  })
})
