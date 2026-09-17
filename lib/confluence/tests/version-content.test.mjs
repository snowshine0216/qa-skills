import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { getPageVersionContent, listPageVersions } from '../version-content.mjs'

const CLOUD = Object.freeze({
  origin: 'cli-profile',
  baseUrl: 'https://x.atlassian.net',
  apiPath: '/wiki/rest/api',
  authType: 'basic',
  email: 'u@example.com',
  token: 'tok',
})

const STORAGE = '<p>historical v3 body</p>'
const PAGE_CREATED = '2024-02-01T00:00:00.000Z'
const VERSION_CREATED = '2025-06-15T00:00:00.000Z'

function jsonResponse(body, init = { status: 200 }) {
  return new Response(JSON.stringify(body), init)
}

function v3Page(version = 3) {
  return {
    id: '42',
    status: 'current',
    title: 'QA Plan',
    createdAt: PAGE_CREATED,
    version: { number: version, createdAt: VERSION_CREATED, minorEdit: false, authorId: 'u' },
    body: { storage: { representation: 'storage', value: STORAGE } },
  }
}

describe('getPageVersionContent', () => {
  it('exact historical body rejects resolved version mismatch', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(v3Page(9)))
    const result = await getPageVersionContent({
      config: CLOUD, pageId: '42', version: 3, fetchImpl,
    })
    expect(result.status).toBe('identity-unresolved')
    expect(result.reason).toBe('resolved-version-mismatch')
    expect(result.requestedVersion).toBe(3)
    expect(result.resolvedVersion).toBe(9)
    expect(result.body).toBeNull()
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const url = new URL(fetchImpl.mock.calls[0][0])
    expect(url.pathname).toBe('/wiki/api/v2/pages/42')
    expect(url.pathname).not.toContain('/wiki/rest/api')
    expect(url.searchParams.get('version')).toBe('3')
    expect(url.searchParams.get('body-format')).toBe('storage')
    expect(url.searchParams.has('expand')).toBe(false)
  })

  it('historical body preserves requested version bytes and availability', async () => {
    const payload = v3Page(3)
    const fetchImpl = vi.fn(async (url, init) => {
      expect(new Headers(init.headers).get('authorization'))
        .toBe(`Basic ${Buffer.from('u@example.com:tok').toString('base64')}`)
      return jsonResponse(payload)
    })
    const result = await getPageVersionContent({
      config: CLOUD, pageId: '42', version: 3, fetchImpl,
    })
    const contentDigest = createHash('sha256').update(STORAGE, 'utf8').digest('hex')
    const responseDigest = createHash('sha256').update(JSON.stringify(payload), 'utf8').digest('hex')
    expect(result.status).toBe('captured')
    expect(result.requestedVersion).toBe(3)
    expect(result.resolvedVersion).toBe(3)
    expect(result.pageCreatedAt).toBe(PAGE_CREATED)
    expect(result.versionAvailableAt).toBe(VERSION_CREATED)
    expect(result.body).toMatchObject({
      format: 'confluence-storage',
      text: STORAGE,
      digest: contentDigest,
      byteLength: Buffer.byteLength(STORAGE, 'utf8'),
    })
    expect(result.responseDigest).toBe(responseDigest)
    expect(result.responseDigest).not.toBe(result.body.digest)
    expect(result.versionAvailableAt).not.toBe(result.retrievedAt)
  })

  it('historical version unavailable never retries latest', async () => {
    const fetchImpl = vi.fn(async (url) => {
      const parsed = new URL(url)
      expect(parsed.searchParams.get('version')).toBe('3')
      expect(parsed.searchParams.has('version')).toBe(true)
      return new Response('not retained', { status: 404, statusText: 'Not Found' })
    })
    const result = await getPageVersionContent({
      config: CLOUD, pageId: '42', version: 3, fetchImpl,
    })
    expect(result.status).toBe('historical-version-unavailable')
    expect(result.body).toBeNull()
    expect(result.resolvedVersion).toBeNull()
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(fetchImpl.mock.calls.some((call) => {
      const url = new URL(call[0])
      return !url.searchParams.has('version') || url.searchParams.get('version') === 'latest'
    })).toBe(false)
  })

  it('non-Cloud deployments stay unsupported-provider', async () => {
    const fetchImpl = vi.fn()
    const result = await getPageVersionContent({
      config: {
        ...CLOUD,
        baseUrl: 'https://confluence.internal.example',
        apiPath: '/rest/api',
      },
      pageId: '42',
      version: 3,
      fetchImpl,
    })
    expect(result.status).toBe('unsupported-format')
    expect(result.reason).toBe('unsupported-provider')
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

describe('listPageVersions', () => {
  it('enumerates Cloud versions without appending legacy apiPath', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({
      results: [{ number: 3, createdAt: VERSION_CREATED }],
      _links: {},
    }))
    const result = await listPageVersions({ config: CLOUD, pageId: '42', fetchImpl })
    expect(result.versions).toEqual([{ number: 3, createdAt: VERSION_CREATED }])
    const url = new URL(fetchImpl.mock.calls[0][0])
    expect(url.pathname).toBe('/wiki/api/v2/pages/42/versions')
    expect(url.pathname).not.toContain('/wiki/rest/api')
    expect(url.searchParams.has('expand')).toBe(false)
  })
})
