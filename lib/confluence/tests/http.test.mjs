import { describe, it, expect, vi } from 'vitest'
import { fetchWithPolicy } from '../http.mjs'

describe('fetchWithPolicy — retry on 429/5xx', () => {
  it('retries once on 503 then succeeds', async () => {
    const responses = [new Response('', { status: 503 }), new Response('ok', { status: 200 })]
    const fetchImpl = vi.fn(async () => responses.shift())
    const sleepImpl = vi.fn(async () => {})
    const res = await fetchWithPolicy('https://x.atlassian.net/wiki/rest/api/content/1', { fetchImpl, sleepImpl })
    expect(res.status).toBe(200)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(sleepImpl).toHaveBeenCalledTimes(1)
  })

  it('honors Retry-After capped at 10s', async () => {
    const responses = [
      new Response('', { status: 503, headers: { 'Retry-After': '30' } }),
      new Response('ok', { status: 200 }),
    ]
    const fetchImpl = vi.fn(async () => responses.shift())
    const sleepImpl = vi.fn(async () => {})
    await fetchWithPolicy('https://x.atlassian.net/a', { fetchImpl, sleepImpl })
    expect(sleepImpl).toHaveBeenCalledWith(10_000)
  })

  it('retries on 429 honoring an un-capped Retry-After', async () => {
    const responses = [
      new Response('', { status: 429, headers: { 'Retry-After': '3' } }),
      new Response('ok', { status: 200 }),
    ]
    const fetchImpl = vi.fn(async () => responses.shift())
    const sleepImpl = vi.fn(async () => {})
    await fetchWithPolicy('https://x.atlassian.net/a', { fetchImpl, sleepImpl })
    expect(sleepImpl).toHaveBeenCalledWith(3_000)
  })

  it('does not retry on 404', async () => {
    const fetchImpl = vi.fn(async () => new Response('nope', { status: 404 }))
    const sleepImpl = vi.fn(async () => {})
    const res = await fetchWithPolicy('https://x.atlassian.net/a', { fetchImpl, sleepImpl })
    expect(res.status).toBe(404)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(sleepImpl).not.toHaveBeenCalled()
  })

  it('does not retry on other 4xx (400)', async () => {
    const fetchImpl = vi.fn(async () => new Response('bad', { status: 400 }))
    const res = await fetchWithPolicy('https://x.atlassian.net/a', { fetchImpl, sleepImpl: vi.fn(async () => {}) })
    expect(res.status).toBe(400)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('gives up after maxRetries and returns the last failing response', async () => {
    const fetchImpl = vi.fn(async () => new Response('', { status: 503 }))
    const sleepImpl = vi.fn(async () => {})
    const res = await fetchWithPolicy('https://x.atlassian.net/a', { fetchImpl, sleepImpl, maxRetries: 2 })
    expect(res.status).toBe(503)
    expect(fetchImpl).toHaveBeenCalledTimes(3) // initial attempt + 2 retries
    expect(sleepImpl).toHaveBeenCalledTimes(2)
  })
})

describe('fetchWithPolicy — redirects', () => {
  it('follows a same-origin redirect and keeps the Authorization header', async () => {
    const calls = []
    const responses = [
      new Response(null, { status: 302, headers: { Location: 'https://x.atlassian.net/wiki/other' } }),
      new Response('final', { status: 200 }),
    ]
    const fetchImpl = vi.fn(async (url, init) => {
      calls.push({ url, headers: new Headers(init.headers) })
      return responses.shift()
    })
    const res = await fetchWithPolicy('https://x.atlassian.net/wiki/rest/api/content/1', {
      fetchImpl,
      headers: { Authorization: 'Basic abc' },
    })
    expect(res.status).toBe(200)
    expect(calls).toHaveLength(2)
    expect(calls[1].url).toBe('https://x.atlassian.net/wiki/other')
    expect(calls[1].headers.get('authorization')).toBe('Basic abc')
  })

  it('drops the Authorization header on a cross-origin redirect', async () => {
    const calls = []
    const responses = [
      new Response(null, { status: 302, headers: { Location: 'https://attacker.example.com/steal' } }),
      new Response('final', { status: 200 }),
    ]
    const fetchImpl = vi.fn(async (url, init) => {
      calls.push({ url, headers: new Headers(init.headers) })
      return responses.shift()
    })
    await fetchWithPolicy('https://x.atlassian.net/wiki/rest/api/content/1', {
      fetchImpl,
      headers: { Authorization: 'Basic abc' },
    })
    expect(calls[1].url).toBe('https://attacker.example.com/steal')
    expect(calls[1].headers.has('authorization')).toBe(false)
  })

  it('throws after exceeding maxRedirects', async () => {
    const fetchImpl = vi.fn(async (url) => new Response(null, { status: 302, headers: { Location: `${url}/next` } }))
    await expect(
      fetchWithPolicy('https://x.atlassian.net/a', { fetchImpl, maxRedirects: 2 })
    ).rejects.toThrow(/exceeded 2 redirects/)
    expect(fetchImpl).toHaveBeenCalledTimes(3)
  })

  // I2 (adversarial review): an attachment-download redirect chain commonly
  // bounces through an auth proxy to a signed blob-storage URL whose query
  // string carries a transient access token. That raw Location header used to
  // be embedded verbatim in the thrown error, which flows uncaught into
  // manifest.failures[].message — a durable, persisted `_fetch.json` run
  // artifact (spec §11: never print attachment download URLs containing
  // transient tokens).
  it('redacts the query string (and any embedded token) from the Location header in the redirect-cap error', async () => {
    const fetchImpl = vi.fn(async () => new Response(null, {
      status: 302,
      headers: { Location: 'https://blob.example.com/wiki/download/attachment/plan.xmind?token=SECRET-TOKEN-123&expires=1' },
    }))
    let caught
    try {
      await fetchWithPolicy('https://x.atlassian.net/a', { fetchImpl, maxRedirects: 1 })
    } catch (err) {
      caught = err
    }
    expect(caught).toBeDefined()
    expect(caught.message).not.toContain('SECRET-TOKEN-123')
    expect(caught.message).not.toContain('?')
    expect(caught.message).not.toContain('token=')
    expect(caught.message).toContain('https://blob.example.com/wiki/download/attachment/plan.xmind')
  })

  it('falls back to a fixed placeholder when the Location header is unparsable even against the current URL', async () => {
    const fetchImpl = vi.fn(async () => new Response(null, {
      status: 302,
      headers: { Location: 'http://[::1' }, // malformed IPv6 literal -- invalid absolute-URL parse
    }))
    await expect(
      fetchWithPolicy('https://x.atlassian.net/a', { fetchImpl, maxRedirects: 0 })
    ).rejects.toThrow(/\[redacted\]/)
  })
})

describe('fetchWithPolicy — timeout', () => {
  it('aborts the request once the composed timeout elapses', async () => {
    const fetchImpl = (url, init) => new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
    })
    await expect(
      fetchWithPolicy('https://x.atlassian.net/a', { fetchImpl, timeoutMs: 20 })
    ).rejects.toThrow()
  })

  it('aborts immediately when the caller signal is already aborted', async () => {
    const controller = new AbortController()
    controller.abort(new Error('caller cancelled'))
    const fetchImpl = (url, init) => new Promise((resolve, reject) => {
      if (init.signal.aborted) return reject(new DOMException('Aborted', 'AbortError'))
      init.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
    })
    await expect(
      fetchWithPolicy('https://x.atlassian.net/a', { fetchImpl, signal: controller.signal })
    ).rejects.toThrow()
  })
})
