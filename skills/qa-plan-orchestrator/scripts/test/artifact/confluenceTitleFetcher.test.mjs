import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  fetchConfluencePageTitle,
  fetchConfluencePageTitleOutcome,
  extractPageId,
  CONFLUENCE_TITLE_OUTCOMES,
} from '../../lib/artifact/confluenceTitleFetcher.mjs'

const ENV = {
  baseUrl: 'https://example.atlassian.net/wiki',
  email: 'tester@example.com',
  apiToken: 'token',
}

const PAGE_URL = 'https://example.atlassian.net/wiki/spaces/X/pages/123/Some+Title'

afterEach(() => vi.unstubAllGlobals())

describe('extractPageId', () => {
  it('parses standard /wiki/spaces/<space>/pages/<id>/<slug> URL', () => {
    expect(extractPageId(
      'https://microstrategy.atlassian.net/wiki/spaces/~645481260/pages/6121718363/Personal+View'
    )).toBe('6121718363')
  })

  it('parses tinyui form by returning null (caller falls back)', () => {
    expect(extractPageId('https://microstrategy.atlassian.net/wiki/x/WwLibAE')).toBeNull()
  })

  it('returns null for non-Confluence URLs', () => {
    expect(extractPageId('https://www.figma.com/design/abc')).toBeNull()
  })

  it('returns null for empty input', () => {
    expect(extractPageId('')).toBeNull()
    expect(extractPageId(null)).toBeNull()
  })
})

// The public signature is what every existing caller sees, and S4 is not
// allowed to change it. These four cases are the pre-S4 test file verbatim.
describe('fetchConfluencePageTitle (public signature, unchanged by S4)', () => {
  it('returns the title for a 200 response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ title: 'Personal View Subscription — Final Solution' }),
    }))
    const result = await fetchConfluencePageTitle(
      'https://example.atlassian.net/wiki/spaces/X/pages/123/Some+Title',
      ENV,
    )
    expect(result).toBe('Personal View Subscription — Final Solution')
  })

  it('returns null when URL has no parseable page id', async () => {
    const result = await fetchConfluencePageTitle('https://example.atlassian.net/wiki/x/abc', ENV)
    expect(result).toBeNull()
  })

  it('returns null on 404', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }))
    const result = await fetchConfluencePageTitle(
      'https://example.atlassian.net/wiki/spaces/X/pages/123/Title',
      ENV,
    )
    expect(result).toBeNull()
  })

  it('returns null when env is missing', async () => {
    const result = await fetchConfluencePageTitle(
      'https://example.atlassian.net/wiki/spaces/X/pages/123/Title',
      {},
    )
    expect(result).toBeNull()
  })

  it('returns string|null and NEVER throws, on every one of the five null paths', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')))
    await expect(fetchConfluencePageTitle(PAGE_URL, ENV)).resolves.toBeNull()

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }))
    await expect(fetchConfluencePageTitle(PAGE_URL, ENV)).resolves.toBeNull()

    await expect(fetchConfluencePageTitle(null, ENV)).resolves.toBeNull()
    await expect(fetchConfluencePageTitle(PAGE_URL, undefined)).resolves.toBeNull()
  })

  it('is exactly outcome.title — the wrapper adds nothing and hides nothing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ title: 'T' }) }))
    const outcome = await fetchConfluencePageTitleOutcome(PAGE_URL, ENV)
    const title = await fetchConfluencePageTitle(PAGE_URL, ENV)
    expect(title).toBe(outcome.title)
  })
})

// The whole point of S4. `null` is byte-identical across five distinct
// returns, so classify() cannot tell them apart from the returned value —
// the fetcher itself has to say which path fired.
describe('fetchConfluencePageTitleOutcome — five distinct null paths', () => {
  it('(1) no pageId: a tinyui URL names the tinyui/non-Confluence path', async () => {
    const outcome = await fetchConfluencePageTitleOutcome('https://example.atlassian.net/wiki/x/abc', ENV)
    expect(outcome.title).toBeNull()
    expect(outcome.outcome).toBe(CONFLUENCE_TITLE_OUTCOMES.NO_PAGE_ID)
    expect(outcome.reason).toMatch(/no page id/i)
    expect(outcome.reason).toContain('https://example.atlassian.net/wiki/x/abc')
  })

  it('(2) missing env: the reason NAMES which credentials are absent', async () => {
    const outcome = await fetchConfluencePageTitleOutcome(PAGE_URL, { baseUrl: ENV.baseUrl })
    expect(outcome.title).toBeNull()
    expect(outcome.outcome).toBe(CONFLUENCE_TITLE_OUTCOMES.MISSING_ENV)
    expect(outcome.reason).toContain('email')
    expect(outcome.reason).toContain('apiToken')
    expect(outcome.reason).not.toContain('baseUrl')
  })

  it('(2b) missing env with nothing supplied at all names all three', async () => {
    const outcome = await fetchConfluencePageTitleOutcome(PAGE_URL, undefined)
    expect(outcome.outcome).toBe(CONFLUENCE_TITLE_OUTCOMES.MISSING_ENV)
    expect(outcome.reason).toContain('baseUrl')
    expect(outcome.reason).toContain('email')
    expect(outcome.reason).toContain('apiToken')
  })

  it('(3) !res.ok: the STATUS CODE is captured, not discarded', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404, statusText: 'Not Found' }))
    const outcome = await fetchConfluencePageTitleOutcome(PAGE_URL, ENV)
    expect(outcome.title).toBeNull()
    expect(outcome.outcome).toBe(CONFLUENCE_TITLE_OUTCOMES.HTTP_ERROR)
    expect(outcome.status).toBe(404)
    expect(outcome.reason).toContain('404')
  })

  it('(3b) a 401 is distinguishable from a 404 by its status', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401 }))
    const outcome = await fetchConfluencePageTitleOutcome(PAGE_URL, ENV)
    expect(outcome.status).toBe(401)
    expect(outcome.reason).toContain('401')
  })

  it('(4) catch: a network throw is named and carries the error text', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED 10.0.0.1:443')))
    const outcome = await fetchConfluencePageTitleOutcome(PAGE_URL, ENV)
    expect(outcome.title).toBeNull()
    expect(outcome.outcome).toBe(CONFLUENCE_TITLE_OUTCOMES.FETCH_THREW)
    expect(outcome.reason).toContain('ECONNREFUSED 10.0.0.1:443')
  })

  it('(4b) a JSON parse throw lands on the same path, still carrying its message', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => { throw new SyntaxError('Unexpected token < in JSON') },
    }))
    const outcome = await fetchConfluencePageTitleOutcome(PAGE_URL, ENV)
    expect(outcome.outcome).toBe(CONFLUENCE_TITLE_OUTCOMES.FETCH_THREW)
    expect(outcome.reason).toContain('Unexpected token')
  })

  it('(5) 200 OK with no usable title — the path the plan does not list', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) }))
    const outcome = await fetchConfluencePageTitleOutcome(PAGE_URL, ENV)
    expect(outcome.title).toBeNull()
    expect(outcome.outcome).toBe(CONFLUENCE_TITLE_OUTCOMES.NO_TITLE_IN_BODY)
    expect(outcome.status).toBe(200)
    expect(outcome.reason).toMatch(/no usable title/i)
  })

  it('(5b) an empty-string title and a non-string title both land on path 5', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ title: '' }) }))
    expect((await fetchConfluencePageTitleOutcome(PAGE_URL, ENV)).outcome)
      .toBe(CONFLUENCE_TITLE_OUTCOMES.NO_TITLE_IN_BODY)

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ title: 42 }) }))
    expect((await fetchConfluencePageTitleOutcome(PAGE_URL, ENV)).outcome)
      .toBe(CONFLUENCE_TITLE_OUTCOMES.NO_TITLE_IN_BODY)
  })

  it('ok: the success path carries the title and the status', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true, status: 200, json: async () => ({ title: 'Personal View Subscription' }),
    }))
    const outcome = await fetchConfluencePageTitleOutcome(PAGE_URL, ENV)
    expect(outcome).toMatchObject({
      title: 'Personal View Subscription',
      outcome: CONFLUENCE_TITLE_OUTCOMES.OK,
      status: 200,
    })
  })

  it('every one of the six outcome codes is distinct — collapsing any two reproduces the bug', async () => {
    const seen = new Set()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ title: 'T' }) }))
    seen.add((await fetchConfluencePageTitleOutcome(PAGE_URL, ENV)).outcome)
    seen.add((await fetchConfluencePageTitleOutcome('https://x/wiki/x/abc', ENV)).outcome)
    seen.add((await fetchConfluencePageTitleOutcome(PAGE_URL, {})).outcome)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500 }))
    seen.add((await fetchConfluencePageTitleOutcome(PAGE_URL, ENV)).outcome)
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('boom')))
    seen.add((await fetchConfluencePageTitleOutcome(PAGE_URL, ENV)).outcome)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) }))
    seen.add((await fetchConfluencePageTitleOutcome(PAGE_URL, ENV)).outcome)

    expect(seen.size).toBe(6)
    expect([...seen].sort()).toEqual(Object.values(CONFLUENCE_TITLE_OUTCOMES).sort())
  })

  it('every outcome carries a non-empty reason — schema.mjs REFUSES a failed/skipped step without one', async () => {
    for (const [stub, url, env] of [
      [{ ok: true, status: 200, json: async () => ({ title: 'T' }) }, PAGE_URL, ENV],
      [null, 'https://x/wiki/x/abc', ENV],
      [null, PAGE_URL, {}],
      [{ ok: false, status: 500 }, PAGE_URL, ENV],
      [{ ok: true, status: 200, json: async () => ({}) }, PAGE_URL, ENV],
    ]) {
      if (stub) vi.stubGlobal('fetch', vi.fn().mockResolvedValue(stub))
      const outcome = await fetchConfluencePageTitleOutcome(url, env)
      expect(outcome.reason.trim().length).toBeGreaterThan(0)
    }
  })

  it('never throws, whatever the transport does', async () => {
    vi.stubGlobal('fetch', vi.fn(() => { throw new Error('sync throw from fetch') }))
    await expect(fetchConfluencePageTitleOutcome(PAGE_URL, ENV)).resolves.toMatchObject({
      outcome: CONFLUENCE_TITLE_OUTCOMES.FETCH_THREW,
    })
  })
})
