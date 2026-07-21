import { describe, it, expect, vi, afterEach } from 'vitest'
import { fetchConfluencePageTitle, extractPageId } from '../../lib/artifact/confluenceTitleFetcher.mjs'

const ENV = {
  baseUrl: 'https://example.atlassian.net/wiki',
  email: 'tester@example.com',
  apiToken: 'token',
}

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

describe('fetchConfluencePageTitle', () => {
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
})
