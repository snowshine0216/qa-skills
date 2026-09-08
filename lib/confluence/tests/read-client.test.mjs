import { describe, it, expect, vi, afterEach } from 'vitest'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { searchPages, listChildren, listAttachments, getPage, downloadAttachment, exportPageMarkdown } from '../read-client.mjs'

const config = { origin: 'env', baseUrl: 'https://x.atlassian.net', apiPath: '/wiki/rest/api', authType: 'basic', email: 'u@example.com', token: 'tok' }

function jsonResponse(body, init = { status: 200 }) {
  return new Response(JSON.stringify(body), init)
}

describe('searchPages', () => {
  it('maps rows from content.{id,title} + top-level excerpt', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({
      results: [{ content: { id: '111', title: 'Page A' }, excerpt: 'snippet A' }],
      _links: {},
    }))
    const { rows, nextStart } = await searchPages({ config, ancestorId: '999', cql: 'type = page', fetchImpl })
    expect(rows).toEqual([{ id: '111', title: 'Page A', excerpt: 'snippet A' }])
    expect(nextStart).toBeNull()
  })

  it('returns nextStart when hasMore and under the 200-row cap', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({
      results: [{ content: { id: '1', title: 'A' }, excerpt: '' }, { content: { id: '2', title: 'B' }, excerpt: '' }],
      _links: { next: '/wiki/rest/api/content/search?cql=x&start=2' },
    }))
    const { nextStart } = await searchPages({ config, cql: 'type = page', start: 0, fetchImpl })
    expect(nextStart).toBe(2)
  })

  it('caps nextStart at null once start+rows would reach 200, even when the API still reports hasMore', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({
      results: Array.from({ length: 5 }, (_, i) => ({ content: { id: String(i), title: `T${i}` }, excerpt: '' })),
      _links: { next: '/wiki/rest/api/content/search?cql=x&start=201' },
    }))
    const { nextStart } = await searchPages({ config, cql: 'type = page', start: 196, fetchImpl })
    expect(nextStart).toBeNull()
  })

  it('nextStart is null when the API reports no next link, regardless of row count', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({
      results: [{ content: { id: '1', title: 'A' }, excerpt: '' }],
      _links: {},
    }))
    const { nextStart } = await searchPages({ config, cql: 'type = page', start: 0, fetchImpl })
    expect(nextStart).toBeNull()
  })

  it('requests /content/search with cql, start, limit query params', async () => {
    let seenUrl
    const fetchImpl = vi.fn(async (url) => { seenUrl = url; return jsonResponse({ results: [], _links: {} }) })
    await searchPages({ config, cql: 'type = page AND siteSearch ~ "object browser"', start: 10, limit: 25, fetchImpl })
    const parsed = new URL(seenUrl)
    expect(parsed.pathname).toBe('/wiki/rest/api/content/search')
    expect(parsed.searchParams.get('cql')).toBe('type = page AND siteSearch ~ "object browser"')
    expect(parsed.searchParams.get('start')).toBe('10')
    expect(parsed.searchParams.get('limit')).toBe('25')
  })

  it('throws a redacted (query-string-free) error on a non-ok response', async () => {
    const fetchImpl = vi.fn(async () => new Response('bad request', { status: 400 }))
    await expect(searchPages({ config, cql: 'type = page', fetchImpl })).rejects.toThrow(/wiki\/rest\/api\/content\/search/)
    await expect(searchPages({ config, cql: 'secret-phrase-should-not-leak', fetchImpl })).rejects.not.toThrow(/secret-phrase-should-not-leak/)
  })

  it('EVD-06 Confluence cap reached while server has next page', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({
      results: Array.from({ length: 5 }, (_, i) => ({ content: { id: String(i), title: `T${i}` }, excerpt: '' })),
      _links: { next: '/wiki/rest/api/content/search?cql=x&start=201' },
    }))
    const page = await searchPages({ config, cql: 'type = page', start: 196, fetchImpl })
    expect(page.nextStart).toBeNull()
    expect(page.serverHasMore).toBe(true)
    expect(page.truncated).toBe(true)
    expect(page.capReason).toBe('client-row-cap')
  })

  it('reports under-cap continuation with completeness fields', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({
      results: [{ content: { id: '1', title: 'A' }, excerpt: '' }, { content: { id: '2', title: 'B' }, excerpt: '' }],
      _links: { next: '/wiki/rest/api/content/search?cql=x&start=2' },
    }))
    const page = await searchPages({ config, cql: 'type = page', start: 0, fetchImpl })
    expect(page.nextStart).toBe(2)
    expect(page.truncated).toBe(false)
    expect(page.serverHasMore).toBe(true)
    expect(page.capReason).toBeNull()
  })

  it('reports no truncation when the API has no next link', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({
      results: [{ content: { id: '1', title: 'A' }, excerpt: '' }],
      _links: {},
    }))
    const page = await searchPages({ config, cql: 'type = page', start: 0, fetchImpl })
    expect(page.nextStart).toBeNull()
    expect(page.truncated).toBe(false)
    expect(page.serverHasMore).toBe(false)
    expect(page.capReason).toBeNull()
  })
})

describe('listChildren', () => {
  it('maps id/title rows and paginates up to the 500 cap', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({
      results: [{ id: '1', title: 'Child A' }],
      _links: { next: '/wiki/rest/api/content/1/child/page?start=1' },
    }))
    const { rows, nextStart } = await listChildren({ config, pageId: '1', start: 0, fetchImpl })
    expect(rows).toMatchObject([{ id: '1', title: 'Child A' }])
    expect(nextStart).toBe(1)
  })

  it('caps nextStart at null once start+rows reaches 500', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({
      results: Array.from({ length: 5 }, (_, i) => ({ id: String(i), title: `C${i}` })),
      _links: { next: '/wiki/rest/api/content/1/child/page?start=501' },
    }))
    const { nextStart } = await listChildren({ config, pageId: '1', start: 496, fetchImpl })
    expect(nextStart).toBeNull()
  })

  it('reports truncation when the 500-row cap hides a server next page', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({
      results: Array.from({ length: 5 }, (_, i) => ({ id: String(i), title: `C${i}` })),
      _links: { next: '/wiki/rest/api/content/1/child/page?start=501' },
    }))
    const page = await listChildren({ config, pageId: '1', start: 496, fetchImpl })
    expect(page.nextStart).toBeNull()
    expect(page.serverHasMore).toBe(true)
    expect(page.truncated).toBe(true)
    expect(page.capReason).toBe('client-row-cap')
  })

  it('maps version, history timestamps, ancestors, status, and web URL metadata', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({
      results: [{
        id: '9', title: 'BCIN-9', status: 'current',
        version: { number: 7, when: '2026-08-02T12:00:00Z' },
        history: { createdDate: '2026-07-01T01:00:00Z' },
        ancestors: [{ id: '1' }, { id: '2' }],
        _links: { webui: '/spaces/CQT/pages/9' },
      }],
      _links: {},
    }))
    const { rows } = await listChildren({ config, pageId: '2', fetchImpl })

    expect(rows[0]).toEqual({
      id: '9', title: 'BCIN-9', status: 'current', version: 7,
      createdAt: '2026-07-01T01:00:00Z', updatedAt: '2026-08-02T12:00:00Z',
      ancestorIds: ['1', '2'], parentId: '2', webui: '/spaces/CQT/pages/9',
    })
  })
})

describe('getPage', () => {
  it('returns one page with expanded identity and lifecycle metadata', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({
      id: '42', title: 'BCIN-42', status: 'current',
      version: { number: 2, when: '2026-08-03T00:00:00Z' },
      history: { createdDate: '2026-08-01T00:00:00Z' },
      ancestors: [{ id: '10' }],
      _links: { webui: '/pages/42' },
    }))

    await expect(getPage({ config, pageId: '42', fetchImpl })).resolves.toMatchObject({
      id: '42', version: 2, parentId: '10', createdAt: '2026-08-01T00:00:00Z',
    })
    const url = new URL(fetchImpl.mock.calls[0][0])
    expect(url.searchParams.get('expand')).toContain('ancestors')
  })

  it('does not put version on the query string when omitted', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({
      id: '42', title: 'BCIN-42', status: 'current',
      version: { number: 2, when: '2026-08-03T00:00:00Z' },
      history: { createdDate: '2026-08-01T00:00:00Z' },
      ancestors: [],
    }))
    await getPage({ config, pageId: '42', fetchImpl })
    const url = new URL(fetchImpl.mock.calls[0][0])
    expect(url.searchParams.has('version')).toBe(false)
    expect(url.searchParams.get('expand')).toBe('version,history,ancestors,space')
  })

  it('puts version=3 on the query string and still maps id/title/version/timestamps', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({
      id: '42', title: 'BCIN-42', status: 'current',
      version: { number: 3, when: '2026-07-15T00:00:00Z' },
      history: { createdDate: '2026-07-01T00:00:00Z' },
      ancestors: [{ id: '10' }],
    }))
    await expect(getPage({ config, pageId: '42', version: 3, fetchImpl })).resolves.toMatchObject({
      id: '42',
      title: 'BCIN-42',
      version: 3,
      createdAt: '2026-07-01T00:00:00Z',
      updatedAt: '2026-07-15T00:00:00Z',
    })
    const url = new URL(fetchImpl.mock.calls[0][0])
    expect(url.searchParams.get('version')).toBe('3')
    expect(url.searchParams.get('expand')).toBe('version,history,ancestors,space')
  })
})

describe('listAttachments', () => {
  it('maps id/title/mediaType/fileSize/version rows', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({
      results: [{
        id: '55', title: 'plan.xmind',
        metadata: { mediaType: 'application/octet-stream' },
        extensions: { fileSize: 12345 },
        version: { number: 3, when: '2026-08-03T02:00:00Z' },
        history: { createdDate: '2026-08-01T01:00:00Z' },
        _links: { download: '/download/55' },
      }],
      _links: {},
    }))
    const { rows } = await listAttachments({ config, pageId: '1', fetchImpl })
    expect(rows).toEqual([{
      id: '55', title: 'plan.xmind', mediaType: 'application/octet-stream', fileSize: 12345,
      version: 3, createdAt: '2026-08-01T01:00:00Z', updatedAt: '2026-08-03T02:00:00Z',
      downloadPath: '/download/55',
    }])
  })

  it('caps nextStart at null once start+rows reaches 500', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({
      results: Array.from({ length: 10 }, (_, i) => ({ id: String(i), title: `A${i}`, metadata: {}, extensions: {}, version: { number: 1 } })),
      _links: { next: '/wiki/rest/api/content/1/child/attachment?start=500' },
    }))
    const { nextStart } = await listAttachments({ config, pageId: '1', start: 490, fetchImpl })
    expect(nextStart).toBeNull()
  })
})

describe('downloadAttachment', () => {
  let dir
  afterEach(() => { if (dir) { rmSync(dir, { recursive: true, force: true }); dir = undefined } })

  it('rejects from Content-Length when it exceeds maxBytes, without writing any file', async () => {
    dir = mkdtempSync(join(tmpdir(), 'confl-dl-'))
    const outputPath = join(dir, 'out.xmind')
    const fetchImpl = vi.fn(async () => new Response('short-body', { status: 200, headers: { 'content-length': '99999999' } }))
    await expect(downloadAttachment({
      config, pageId: '1', attachment: { id: '55' }, outputPath, maxBytes: 1000, fetchImpl,
    })).rejects.toThrow(/maxBytes/)
    expect(existsSync(outputPath)).toBe(false)
    expect(readdirSync(dir)).toEqual([])
  })

  it('rejects mid-stream when actual bytes exceed maxBytes with no Content-Length header, and cleans up the temp file', async () => {
    dir = mkdtempSync(join(tmpdir(), 'confl-dl-'))
    const outputPath = join(dir, 'out.xmind')
    const bigBody = 'x'.repeat(5000)
    const fetchImpl = vi.fn(async () => new Response(bigBody, { status: 200 }))
    await expect(downloadAttachment({
      config, pageId: '1', attachment: { id: '55' }, outputPath, maxBytes: 1000, fetchImpl,
    })).rejects.toThrow(/maxBytes/)
    expect(existsSync(outputPath)).toBe(false)
    expect(readdirSync(dir)).toEqual([]) // temp file removed
  })

  it('streams to outputPath with correct byte count and sha256, using the /wiki/rest/api download URL', async () => {
    dir = mkdtempSync(join(tmpdir(), 'confl-dl-'))
    const outputPath = join(dir, 'out.xmind')
    const payload = 'the quick brown fox jumps over the lazy dog'
    let seenUrl
    const fetchImpl = vi.fn(async (url) => { seenUrl = url; return new Response(payload, { status: 200 }) })
    const result = await downloadAttachment({ config, pageId: '4242', attachment: { id: '55' }, outputPath, maxBytes: 10_000, fetchImpl })
    expect(result.bytes).toBe(Buffer.byteLength(payload))
    expect(result.sha256).toBe(createHash('sha256').update(payload).digest('hex'))
    expect(readFileSync(outputPath, 'utf8')).toBe(payload)
    expect(seenUrl).toBe('https://x.atlassian.net/wiki/rest/api/content/4242/child/attachment/55/download')
  })

  it('sends a Basic Authorization header built from config.email/token', async () => {
    dir = mkdtempSync(join(tmpdir(), 'confl-dl-'))
    const outputPath = join(dir, 'out.xmind')
    let seenHeaders
    const fetchImpl = vi.fn(async (url, init) => { seenHeaders = new Headers(init.headers); return new Response('ok', { status: 200 }) })
    await downloadAttachment({ config, pageId: '1', attachment: { id: '55' }, outputPath, maxBytes: 100, fetchImpl })
    const expected = `Basic ${Buffer.from('u@example.com:tok').toString('base64')}`
    expect(seenHeaders.get('authorization')).toBe(expected)
  })

  it('sends a Bearer Authorization header when config.authType is bearer', async () => {
    dir = mkdtempSync(join(tmpdir(), 'confl-dl-'))
    const outputPath = join(dir, 'out.xmind')
    const bearerConfig = { ...config, authType: 'bearer', token: 'bearer-tok', email: undefined }
    let seenHeaders
    const fetchImpl = vi.fn(async (url, init) => { seenHeaders = new Headers(init.headers); return new Response('ok', { status: 200 }) })
    await downloadAttachment({ config: bearerConfig, pageId: '1', attachment: { id: '55' }, outputPath, maxBytes: 100, fetchImpl })
    expect(seenHeaders.get('authorization')).toBe('Bearer bearer-tok')
  })
})

describe('exportPageMarkdown', () => {
  let dir
  afterEach(() => { if (dir) { rmSync(dir, { recursive: true, force: true }); dir = undefined } })

  it('normalizes a nested confluence-cli export to the requested flat outputPath and reads the title', async () => {
    dir = mkdtempSync(join(tmpdir(), 'confl-export-'))
    const outputPath = join(dir, '4242.page.md')
    const spawnSyncFn = vi.fn((_cmd, args) => {
      const destDir = args[args.indexOf('--dest') + 1]
      const filename = args[args.indexOf('--file') + 1]
      const nested = join(destDir, 'My Real Page Title')
      mkdirSync(nested, { recursive: true })
      writeFileSync(join(nested, filename), '# My Real Page Title\n\nBody text.\n')
      writeFileSync(join(nested, '.confluence-export.json'), JSON.stringify({ pageId: '4242', title: 'My Real Page Title' }))
      return { status: 0, stdout: '', stderr: '' }
    })
    const result = await exportPageMarkdown({ pageId: '4242', outputPath, spawnSyncFn })
    expect(result.pageId).toBe('4242')
    expect(result.title).toBe('My Real Page Title')
    expect(result.outputPath).toBe(outputPath)
    expect(existsSync(outputPath)).toBe(true)
    expect(readFileSync(outputPath, 'utf8')).toContain('Body text.')
    expect(result.sha256).toBe(createHash('sha256').update(readFileSync(outputPath, 'utf8')).digest('hex'))
    // nested subdir's .md + metadata are cleaned up once promoted to flat
    expect(existsSync(join(dir, 'My Real Page Title', '4242.page.md'))).toBe(false)
  })

  it('accepts a flat (non-nested) export and falls back to pageId when no metadata file is present', async () => {
    dir = mkdtempSync(join(tmpdir(), 'confl-export-'))
    const outputPath = join(dir, '4242.page.md')
    const spawnSyncFn = vi.fn(() => {
      writeFileSync(outputPath, 'flat body\n')
      return { status: 0, stdout: '', stderr: '' }
    })
    const result = await exportPageMarkdown({ pageId: '4242', outputPath, spawnSyncFn })
    expect(result.title).toBe('4242')
    expect(readFileSync(outputPath, 'utf8')).toBe('flat body\n')
  })

  it('throws when the CLI exits non-zero', async () => {
    dir = mkdtempSync(join(tmpdir(), 'confl-export-'))
    const outputPath = join(dir, '4242.page.md')
    const spawnSyncFn = vi.fn(() => ({ status: 1, stdout: '', stderr: 'confluence: 404 Not Found' }))
    await expect(exportPageMarkdown({ pageId: '4242', outputPath, spawnSyncFn })).rejects.toThrow(/404 Not Found/)
  })

  // I4 (adversarial review): the `confluence` CLI is a separate trust
  // boundary — if it ever echoes a request URL (with a query-string token) on
  // stderr, that text used to be captured verbatim, then persisted into
  // manifest.failures[].message via hydratePageBody's catch block
  // (_fetch.json). scrubStderr must strip the query string from any
  // URL-shaped substring before it ever reaches the thrown error.
  it('redacts a query-string token from a URL embedded in CLI stderr before throwing', async () => {
    dir = mkdtempSync(join(tmpdir(), 'confl-export-'))
    const outputPath = join(dir, '4242.page.md')
    const spawnSyncFn = vi.fn(() => ({
      status: 1,
      stdout: '',
      stderr: 'confluence: request to https://x.atlassian.net/wiki/rest/api/content/4242?token=SECRET-TOKEN-123 failed with 401',
    }))
    let caught
    try {
      await exportPageMarkdown({ pageId: '4242', outputPath, spawnSyncFn })
    } catch (err) {
      caught = err
    }
    expect(caught).toBeDefined()
    expect(caught.message).not.toContain('SECRET-TOKEN-123')
    expect(caught.message).not.toContain('?')
    expect(caught.message).toContain('https://x.atlassian.net/wiki/rest/api/content/4242')
    expect(caught.message).toContain('401')
  })

  it('throws when spawnSync itself errors (e.g. ENOENT/timeout)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'confl-export-'))
    const outputPath = join(dir, '4242.page.md')
    const spawnSyncFn = vi.fn(() => ({ status: null, stdout: '', stderr: '', error: new Error('ENOENT: confluence not found') }))
    await expect(exportPageMarkdown({ pageId: '4242', outputPath, spawnSyncFn })).rejects.toThrow(/ENOENT/)
  })

  it('throws when the CLI reports success but produces no findable file', async () => {
    dir = mkdtempSync(join(tmpdir(), 'confl-export-'))
    const outputPath = join(dir, '4242.page.md')
    const spawnSyncFn = vi.fn(() => ({ status: 0, stdout: '', stderr: '' }))
    await expect(exportPageMarkdown({ pageId: '4242', outputPath, spawnSyncFn })).rejects.toThrow(/produced no/)
  })
})
