import { describe, it, expect, vi } from 'vitest'
import { buildAuthHeader, buildRequestOptions, jiraRequest, getIssue, addComment, searchIssues, getIssueRemoteLinks, getIssueComments } from '../client.mjs'

describe('buildAuthHeader', () => {
  it('returns correct Basic header value', () => {
    const expected = 'Basic ' + Buffer.from('user@example.com:token').toString('base64')
    expect(buildAuthHeader('user@example.com', 'token')).toBe(expected)
  })
})

describe('buildRequestOptions', () => {
  it('builds GET options without body', () => {
    const opts = buildRequestOptions('GET', 'Basic xxx')
    expect(opts).toMatchObject({
      method: 'GET',
      headers: { Authorization: 'Basic xxx', Accept: 'application/json' },
    })
    expect(opts.body).toBeUndefined()
  })

  it('builds POST options with stringified body', () => {
    const opts = buildRequestOptions('POST', 'Basic xxx', { key: 'val' })
    expect(opts.body).toBe('{"key":"val"}')
    expect(opts.headers['Content-Type']).toBe('application/json')
  })
})

describe('jiraRequest', () => {
  it('calls fetch with correct URL and options', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ id: '1' }),
    })
    vi.stubGlobal('fetch', mockFetch)
    const cfg = { baseUrl: 'https://jira.test', email: 'test@example.com', token: 'tok' }
    await jiraRequest(cfg, 'GET', '/rest/api/3/issue/PROJ-1')
    expect(mockFetch).toHaveBeenCalledWith(
      'https://jira.test/rest/api/3/issue/PROJ-1',
      expect.objectContaining({ method: 'GET' })
    )
    vi.unstubAllGlobals()
  })

  it('throws JIRA_API_ERROR on non-2xx response', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false, status: 401,
      text: () => Promise.resolve('Unauthorized'),
    })
    vi.stubGlobal('fetch', mockFetch)
    const cfg = { baseUrl: 'https://jira.test', email: 'test@example.com', token: 'tok' }
    await expect(jiraRequest(cfg, 'GET', '/rest/api/3/issue/X-1'))
      .rejects.toMatchObject({ type: 'JIRA_API_ERROR', status: 401 })
    vi.unstubAllGlobals()
  })

  it('returns null for 204 No Content response', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: true, status: 204 })
    vi.stubGlobal('fetch', mockFetch)
    const cfg = { baseUrl: 'https://jira.test', email: 'test@example.com', token: 'tok' }
    const result = await jiraRequest(cfg, 'DELETE', '/rest/api/3/issue/X-1')
    expect(result).toBeNull()
    vi.unstubAllGlobals()
  })
})

describe('searchIssues', () => {
  it('calls jiraRequest with jql body', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ issues: [] }),
    })
    vi.stubGlobal('fetch', mockFetch)
    const cfg = { baseUrl: 'https://jira.test', email: 'test@example.com', token: 'tok' }
    await searchIssues(cfg, 'project = PROJ', ['summary'])
    expect(mockFetch).toHaveBeenCalledWith(
      'https://jira.test/rest/api/3/issue/search',
      expect.objectContaining({ method: 'POST' })
    )
    vi.unstubAllGlobals()
  })
})

describe('getIssueRemoteLinks', () => {
  it('calls GET /rest/api/3/issue/:key/remotelink', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve([]),
    })
    vi.stubGlobal('fetch', mockFetch)
    const cfg = { baseUrl: 'https://jira.test', email: 'test@example.com', token: 'tok' }
    await getIssueRemoteLinks(cfg, 'PROJ-42')
    expect(mockFetch).toHaveBeenCalledWith(
      'https://jira.test/rest/api/3/issue/PROJ-42/remotelink',
      expect.objectContaining({ method: 'GET' })
    )
    vi.unstubAllGlobals()
  })
})

describe('getIssueComments', () => {
  it('calls GET /rest/api/3/issue/:key/comment with maxResults', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ comments: [] }),
    })
    vi.stubGlobal('fetch', mockFetch)
    const cfg = { baseUrl: 'https://jira.test', email: 'test@example.com', token: 'tok' }
    await getIssueComments(cfg, 'PROJ-42')
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/rest/api/3/issue/PROJ-42/comment'),
      expect.objectContaining({ method: 'GET' })
    )
    vi.unstubAllGlobals()
  })
})

describe('getIssue', () => {
  it('calls GET /rest/api/3/issue/:key', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ key: 'PROJ-1', fields: {} }),
    })
    vi.stubGlobal('fetch', mockFetch)
    const cfg = { baseUrl: 'https://jira.test', email: 'test@example.com', token: 'tok' }
    const result = await getIssue(cfg, 'PROJ-1')
    expect(mockFetch).toHaveBeenCalledWith(
      'https://jira.test/rest/api/3/issue/PROJ-1',
      expect.objectContaining({ method: 'GET' })
    )
    expect(result).toMatchObject({ key: 'PROJ-1' })
    vi.unstubAllGlobals()
  })
})

describe('addComment', () => {
  it('calls POST /rest/api/3/issue/:key/comment with ADF body', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ id: '10001' }),
    })
    vi.stubGlobal('fetch', mockFetch)
    const cfg = { baseUrl: 'https://jira.test', email: 'test@example.com', token: 'tok' }
    const adfDoc = { type: 'doc', version: 1, content: [] }
    await addComment(cfg, 'PROJ-1', adfDoc)
    expect(mockFetch).toHaveBeenCalledWith(
      'https://jira.test/rest/api/3/issue/PROJ-1/comment',
      expect.objectContaining({ method: 'POST' })
    )
    const calledBody = JSON.parse(mockFetch.mock.calls[0][1].body)
    expect(calledBody).toEqual({ body: adfDoc })
    vi.unstubAllGlobals()
  })
})
