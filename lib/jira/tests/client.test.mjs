import { describe, it, expect, vi } from 'vitest'
import {
  addComment,
  buildAuthHeader,
  buildRequestOptions,
  getAllIssueChangelog,
  getAllIssueComments,
  getIssue,
  getIssueComments,
  getIssueRemoteLinks,
  getJiraFields,
  jiraRequest,
  searchIssues,
  searchJqlPages,
  setAssignee,
} from '../client.mjs'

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
    expect(mockFetch.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal)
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
      .rejects.toMatchObject({ type: 'JIRA_API_ERROR', status: 401, retryAfter: undefined })
    vi.unstubAllGlobals()
  })

  it('attaches retryAfter from the Retry-After header on non-OK responses', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      headers: { get: (name) => name.toLowerCase() === 'retry-after' ? '2' : null },
      text: () => Promise.resolve('Too Many Requests'),
    })
    vi.stubGlobal('fetch', mockFetch)
    const cfg = { baseUrl: 'https://jira.test', email: 'test@example.com', token: 'tok' }
    await expect(jiraRequest(cfg, 'GET', '/rest/api/3/issue/X-1'))
      .rejects.toMatchObject({ type: 'JIRA_API_ERROR', status: 429, retryAfter: '2' })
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

describe('searchJqlPages', () => {
  it('follows nextPageToken through the current Jira search endpoint', async () => {
    const request = vi.fn()
      .mockResolvedValueOnce({ issues: [{ key: 'BCDA-1' }], nextPageToken: 'page-2' })
      .mockResolvedValueOnce({ issues: [{ key: 'BCDA-2' }] })
    const input = { jql: 'project = BCDA', fields: ['key', 'summary'], maxResults: 50 }

    const result = await searchJqlPages({ baseUrl: 'https://jira.test' }, input, { request })

    expect(result).toEqual({
      issues: [{ key: 'BCDA-1' }, { key: 'BCDA-2' }],
      pageCount: 2,
    })
    expect(request.mock.calls).toEqual([
      [
        { baseUrl: 'https://jira.test' },
        'POST',
        '/rest/api/3/search/jql',
        { jql: 'project = BCDA', fields: ['key', 'summary'], maxResults: 50 },
      ],
      [
        { baseUrl: 'https://jira.test' },
        'POST',
        '/rest/api/3/search/jql',
        { jql: 'project = BCDA', fields: ['key', 'summary'], maxResults: 50, nextPageToken: 'page-2' },
      ],
    ])
    expect(input).toEqual({ jql: 'project = BCDA', fields: ['key', 'summary'], maxResults: 50 })
  })

  it('fails instead of looping when Jira repeats a nextPageToken', async () => {
    const request = vi.fn()
      .mockResolvedValueOnce({ issues: [], nextPageToken: 'same-token' })
      .mockResolvedValueOnce({ issues: [], nextPageToken: 'same-token' })
      .mockRejectedValueOnce(new Error('unbounded pagination'))

    await expect(searchJqlPages({}, { jql: 'project = BCDA' }, { request }))
      .rejects.toThrow('Jira repeated nextPageToken: same-token')
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('fails closed when a successful search response omits the issues array', async () => {
    const request = vi.fn().mockResolvedValue({})

    await expect(searchJqlPages({}, { jql: 'project = BCDA' }, { request }))
      .rejects.toThrow('Jira search response field issues must be an array')
  })
})

describe('getAllIssueComments', () => {
  it('EVD-01 Decisive comment after item 100 is retrieved when pageSize is 100 and total is 101', async () => {
    const firstPage = Array.from({ length: 100 }, (_, index) => ({
      id: String(index + 1),
      body: `comment-${index + 1}`,
    }))
    const request = vi.fn()
      .mockResolvedValueOnce({
        startAt: 0,
        maxResults: 100,
        total: 101,
        comments: firstPage,
      })
      .mockResolvedValueOnce({
        startAt: 100,
        maxResults: 100,
        total: 101,
        comments: [{ id: '101', body: 'decisive-after-100' }],
      })

    const comments = await getAllIssueComments({}, 'BCDA-1', { request, pageSize: 100 })

    expect(comments).toHaveLength(101)
    expect(comments[100]).toEqual({ id: '101', body: 'decisive-after-100' })
    expect(request.mock.calls.map((call) => call[2])).toEqual([
      '/rest/api/3/issue/BCDA-1/comment?startAt=0&maxResults=100',
      '/rest/api/3/issue/BCDA-1/comment?startAt=100&maxResults=100',
    ])
  })

  it('collects every offset-paginated comment in source order', async () => {
    const request = vi.fn()
      .mockResolvedValueOnce({
        startAt: 0,
        maxResults: 2,
        total: 3,
        comments: [{ id: '1' }, { id: '2' }],
      })
      .mockResolvedValueOnce({
        startAt: 2,
        maxResults: 2,
        total: 3,
        comments: [{ id: '3' }],
      })

    const comments = await getAllIssueComments({}, 'BCDA-1', { request, pageSize: 2 })

    expect(comments).toEqual([{ id: '1' }, { id: '2' }, { id: '3' }])
    expect(request.mock.calls.map((call) => call[2])).toEqual([
      '/rest/api/3/issue/BCDA-1/comment?startAt=0&maxResults=2',
      '/rest/api/3/issue/BCDA-1/comment?startAt=2&maxResults=2',
    ])
  })

  it('fails closed when Jira returns an empty page before its advertised total', async () => {
    const request = vi.fn().mockResolvedValue({
      startAt: 0, maxResults: 100, total: 2, comments: [],
    })

    await expect(getAllIssueComments({}, 'BCDA-1', { request }))
      .rejects.toThrow('Jira pagination stopped at 0 of 2 items')
  })

  it('fails closed when a successful comment response omits the comments array', async () => {
    const request = vi.fn().mockResolvedValue({ total: 0 })

    await expect(getAllIssueComments({}, 'BCDA-1', { request }))
      .rejects.toThrow('Jira comments response field comments must be an array')
  })
})

describe('getAllIssueChangelog', () => {
  it('collects every changelog page from values', async () => {
    const request = vi.fn()
      .mockResolvedValueOnce({
        startAt: 0,
        maxResults: 1,
        total: 2,
        values: [{ id: 'history-1' }],
      })
      .mockResolvedValueOnce({
        startAt: 1,
        maxResults: 1,
        total: 2,
        values: [{ id: 'history-2' }],
      })

    const histories = await getAllIssueChangelog({}, 'BCDA-1', { request, pageSize: 1 })

    expect(histories).toEqual([{ id: 'history-1' }, { id: 'history-2' }])
    expect(request.mock.calls.map((call) => call[2])).toEqual([
      '/rest/api/3/issue/BCDA-1/changelog?startAt=0&maxResults=1',
      '/rest/api/3/issue/BCDA-1/changelog?startAt=1&maxResults=1',
    ])
  })

  it('fails closed when a successful changelog response omits the values array', async () => {
    const request = vi.fn().mockResolvedValue({ total: 0 })

    await expect(getAllIssueChangelog({}, 'BCDA-1', { request }))
      .rejects.toThrow('Jira changelog response field values must be an array')
  })
})

describe('getJiraFields', () => {
  it('loads the Jira field catalog without pagination', async () => {
    const request = vi.fn().mockResolvedValue([{ id: 'customfield_1', name: 'Release' }])

    const fields = await getJiraFields({}, { request })

    expect(fields).toEqual([{ id: 'customfield_1', name: 'Release' }])
    expect(request).toHaveBeenCalledWith({}, 'GET', '/rest/api/3/field')
  })
})

describe('setAssignee', () => {
  it('calls PUT /rest/api/3/issue/:key/assignee with accountId', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: true, status: 204 })
    vi.stubGlobal('fetch', mockFetch)
    const cfg = { baseUrl: 'https://jira.test', email: 'test@example.com', token: 'tok' }
    const result = await setAssignee(cfg, 'PROJ-1', 'account-123')
    expect(result).toBeNull()
    expect(mockFetch).toHaveBeenCalledWith(
      'https://jira.test/rest/api/3/issue/PROJ-1/assignee',
      expect.objectContaining({ method: 'PUT' }),
    )
    expect(JSON.parse(mockFetch.mock.calls[0][1].body)).toEqual({ accountId: 'account-123' })
    vi.unstubAllGlobals()
  })
})
