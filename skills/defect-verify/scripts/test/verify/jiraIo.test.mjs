// I/O edge for Jira: bounded child processes and the transitions fetch.
import { describe, it, expect } from 'vitest'
import { runBounded, jiraTimeoutMs, fetchTransitions, fetchIssueWithNames, fetchComments, fetchMyself, DEFAULT_JIRA_TIMEOUT_MS } from '../../lib/verify/jiraIo.mjs'

describe('jiraTimeoutMs', () => {
  it('defaults to 60000', () => {
    expect(DEFAULT_JIRA_TIMEOUT_MS).toBe(60000)
    expect(jiraTimeoutMs({})).toBe(60000)
  })
  it('reads DEFECT_VERIFY_JIRA_TIMEOUT_MS', () => {
    expect(jiraTimeoutMs({ DEFECT_VERIFY_JIRA_TIMEOUT_MS: '1500' })).toBe(1500)
  })
  it('ignores a value that is not a positive integer', () => {
    for (const v of ['', 'soon', '0', '-5', '1.5']) expect(jiraTimeoutMs({ DEFECT_VERIFY_JIRA_TIMEOUT_MS: v })).toBe(60000)
  })
})

describe('runBounded', () => {
  it('closes the child stdin, so a child that reads stdin to EOF finishes', async () => {
    const out = await runBounded('bash', ['-c', 'cat >/dev/null; echo done'], { timeoutMs: 5000, env: process.env })
    expect(out).toBe('done\n')
  }, 10000)
  it('kills a child that outlives the timeout and rejects with "timed out after <n> ms"', async () => {
    const started = Date.now()
    await expect(runBounded('bash', ['-c', 'exec sleep 30'], { timeoutMs: 300, env: process.env })).rejects.toThrow(/timed out after 300 ms/)
    expect(Date.now() - started).toBeLessThan(5000)
  }, 10000)
  it('a non-zero exit rejects with the child stderr', async () => {
    await expect(runBounded('bash', ['-c', 'echo nope >&2; exit 2'], { timeoutMs: 5000, env: process.env })).rejects.toThrow(/nope/)
  }, 10000)
  it('a command that cannot start rejects', async () => {
    await expect(runBounded('/no/such/binary', [], { timeoutMs: 5000, env: process.env })).rejects.toThrow(/ENOENT/)
  }, 10000)
})

const ENV = Object.freeze({
  JIRA_BASE_URL: 'https://jira.example.invalid/',
  JIRA_EMAIL: 'bot@example.invalid',
  JIRA_API_TOKEN: 'tok',
  DEFECT_VERIFY_JIRA_TIMEOUT_MS: '1234',
})

const fakeFetch = (response) => {
  const calls = []
  const impl = async (url, init) => {
    calls.push({ url, init })
    return response
  }
  return { calls, impl }
}

const jsonResponse = (status, body) => ({ ok: status < 300, status, statusText: 'x', json: async () => body, text: async () => JSON.stringify(body) })

describe('fetchTransitions', () => {
  it('GETs the issue transitions with Basic auth and a timeout signal, and returns the list', async () => {
    const transitions = [{ id: '31', name: 'Resolve', to: { name: 'Done' } }]
    const f = fakeFetch(jsonResponse(200, { transitions }))
    expect(await fetchTransitions('BCVE-7', ENV, { fetchImpl: f.impl })).toEqual(transitions)
    const [{ url, init }] = f.calls
    expect(url).toBe('https://jira.example.invalid/rest/api/3/issue/BCVE-7/transitions')
    expect(init.headers.Authorization).toBe('Basic ' + Buffer.from('bot@example.invalid:tok').toString('base64'))
    expect(init.headers.Accept).toBe('application/json')
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })
  it('a non-2xx response rejects with the status', async () => {
    const f = fakeFetch(jsonResponse(404, { errorMessages: ['Issue does not exist'] }))
    await expect(fetchTransitions('BCVE-7', ENV, { fetchImpl: f.impl })).rejects.toThrow(/404[\s\S]*Issue does not exist/)
  })
  it('missing Jira config rejects before any request', async () => {
    const f = fakeFetch(jsonResponse(200, { transitions: [] }))
    await expect(fetchTransitions('BCVE-7', { JIRA_BASE_URL: 'https://x.invalid' }, { fetchImpl: f.impl })).rejects.toThrow(/JIRA_EMAIL/)
    expect(f.calls).toEqual([])
  })
  it('a timeout abort rejects with "timed out after <n> ms"', async () => {
    const impl = async () => { throw Object.assign(new Error('aborted'), { name: 'TimeoutError' }) }
    await expect(fetchTransitions('BCVE-7', ENV, { fetchImpl: impl })).rejects.toThrow(/timed out after 1234 ms/)
  })
})

describe('fetchIssueWithNames (owner verb)', () => {
  it('GETs the issue with expand=names and returns the body', async () => {
    const body = { key: 'BCVE-7', names: { customfield_1: 'QA Owner' }, fields: {} }
    const f = fakeFetch(jsonResponse(200, body))
    expect(await fetchIssueWithNames('BCVE-7', ENV, { fetchImpl: f.impl })).toEqual(body)
    const [{ url, init }] = f.calls
    expect(url).toBe('https://jira.example.invalid/rest/api/3/issue/BCVE-7?expand=names')
    expect(init.method).toBe('GET')
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })
  it('a non-2xx response rejects with the status', async () => {
    const f = fakeFetch(jsonResponse(404, { errorMessages: ['Issue does not exist'] }))
    await expect(fetchIssueWithNames('BCVE-7', ENV, { fetchImpl: f.impl })).rejects.toThrow(/404/)
  })
  it('missing Jira config rejects before any request', async () => {
    const f = fakeFetch(jsonResponse(200, {}))
    await expect(fetchIssueWithNames('BCVE-7', {}, { fetchImpl: f.impl })).rejects.toThrow(/missing Jira config/)
    expect(f.calls).toEqual([])
  })
})

describe('fetchComments (comment-today)', () => {
  it('GETs the newest 50 comments with Basic auth and returns the list', async () => {
    const comments = [{ id: '10' }]
    const f = fakeFetch(jsonResponse(200, { comments }))
    expect(await fetchComments('BCVE-7', ENV, { fetchImpl: f.impl })).toEqual(comments)
    const [{ url, init }] = f.calls
    expect(url).toBe('https://jira.example.invalid/rest/api/3/issue/BCVE-7/comment?orderBy=-created&maxResults=50')
    expect(init.method).toBe('GET')
    expect(init.headers.Authorization).toBe('Basic ' + Buffer.from('bot@example.invalid:tok').toString('base64'))
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })
  it('a body without comments is an empty list; a non-2xx rejects with the status', async () => {
    expect(await fetchComments('BCVE-7', ENV, { fetchImpl: fakeFetch(jsonResponse(200, {})).impl })).toEqual([])
    await expect(fetchComments('BCVE-7', ENV, { fetchImpl: fakeFetch(jsonResponse(403, {})).impl })).rejects.toThrow(/comments for BCVE-7: HTTP 403/)
  })
  it('missing Jira config rejects before any request', async () => {
    const f = fakeFetch(jsonResponse(200, {}))
    await expect(fetchComments('BCVE-7', {}, { fetchImpl: f.impl })).rejects.toThrow(/missing Jira config/)
    expect(f.calls).toEqual([])
  })
})

describe('fetchMyself (comment-today)', () => {
  it('GETs /rest/api/3/myself and returns the user', async () => {
    const f = fakeFetch(jsonResponse(200, { accountId: 'me' }))
    expect(await fetchMyself(ENV, { fetchImpl: f.impl })).toEqual({ accountId: 'me' })
    expect(f.calls[0].url).toBe('https://jira.example.invalid/rest/api/3/myself')
    expect(f.calls[0].init.headers.Accept).toBe('application/json')
  })
  it('a non-2xx rejects with the status', async () => {
    await expect(fetchMyself(ENV, { fetchImpl: fakeFetch(jsonResponse(401, {})).impl })).rejects.toThrow(/myself: HTTP 401/)
  })
})
