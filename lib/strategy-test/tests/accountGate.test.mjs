// lib/strategy-test/tests/accountGate.test.mjs
// Integration at the HTTP boundary: a real local server stands in for the
// Library REST API; nothing in the module under test is mocked.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { createServer } from 'node:http'
import { resolveAccounts, normalizeLibraryUrl, runAccountGate, applyBypassExemption } from '../accountGate.mjs'

const TUTORIAL = 'B7CA92F04B9FAE8D941C3E9B7E0CD754'
const grant = (id) => ({ id, name: `p${id}`, projects: [{ id: TUTORIAL, isAllowed: true }] })
const USERS = {
  bypass: { pass: 'pw-b', privileges: [grant('1'), grant('16')] },
  clean: { pass: 'pw-c', privileges: [grant('1')] },
}

function startFakeLibrary() {
  const calls = []
  const sessions = new Map()
  const server = createServer((req, res) => {
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      calls.push({ method: req.method, url: req.url })
      if (req.method === 'POST' && req.url === '/MicroStrategyLibrary/api/auth/login') {
        const { username, password } = JSON.parse(body || '{}')
        if (USERS[username]?.pass !== password) {
          res.writeHead(401, { 'content-type': 'application/json' })
          return res.end(JSON.stringify({ code: 'ERR003', message: 'Login failure' }))
        }
        const token = `tok-${username}`
        sessions.set(token, username)
        res.writeHead(204, { 'x-mstr-authtoken': token, 'set-cookie': `JSESSIONID=js-${username}; Path=/` })
        return res.end()
      }
      const user = sessions.get(req.headers['x-mstr-authtoken'])
      const cookieOk = user && (req.headers.cookie || '').includes(`JSESSIONID=js-${user}`)
      if (req.method === 'GET' && req.url === '/MicroStrategyLibrary/api/sessions/privileges') {
        if (!cookieOk) { res.writeHead(401); return res.end('{"code":"ERR009"}') }
        res.writeHead(200, { 'content-type': 'application/json' })
        return res.end(JSON.stringify({ privileges: USERS[user].privileges }))
      }
      if (req.method === 'POST' && req.url === '/MicroStrategyLibrary/api/auth/logout') {
        res.writeHead(204); return res.end()
      }
      res.writeHead(404); res.end()
    })
  })
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const url = `http://127.0.0.1:${server.address().port}/MicroStrategyLibrary`
      resolve({ server, url, calls })
    })
  })
}

describe('normalizeLibraryUrl', () => {
  it('strips trailing slashes, /app and /api', () => {
    expect(normalizeLibraryUrl('https://h/MicroStrategyLibrary/')).toBe('https://h/MicroStrategyLibrary')
    expect(normalizeLibraryUrl('https://h/MicroStrategyLibrary/app')).toBe('https://h/MicroStrategyLibrary')
    expect(normalizeLibraryUrl('https://h/MicroStrategyLibrary/api/')).toBe('https://h/MicroStrategyLibrary')
  })
})

describe('resolveAccounts', () => {
  const env = {
    QA_LANE_1_USER: 'u1', QA_LANE_1_PASS: 'p1',
    QA_LIBRARY_DEFAULT_URL: 'https://own/MicroStrategyLibrary', QA_LIBRARY_DEFAULT_USER: 'u2', QA_LIBRARY_DEFAULT_PASS: 'p2',
  }

  it('reads <PREFIX>_USER/_PASS and prefers <PREFIX>_URL over the default URL', () => {
    const { accounts, errors } = resolveAccounts(['QA_LANE_1', 'QA_LIBRARY_DEFAULT'], env, 'https://dflt/MicroStrategyLibrary')
    expect(errors).toEqual([])
    expect(accounts).toEqual([
      { prefix: 'QA_LANE_1', url: 'https://dflt/MicroStrategyLibrary', user: 'u1', pass: 'p1' },
      { prefix: 'QA_LIBRARY_DEFAULT', url: 'https://own/MicroStrategyLibrary', user: 'u2', pass: 'p2' },
    ])
  })

  it('reports every missing variable by name, never by value', () => {
    const { errors } = resolveAccounts(['QA_LANE_1', 'QA_LANE_9'], env, undefined)
    expect(errors).toEqual([
      'QA_LANE_1: missing QA_LANE_1_URL (or --url)',
      'QA_LANE_9: missing QA_LANE_9_URL (or --url), QA_LANE_9_USER, QA_LANE_9_PASS',
    ])
  })

  it('treats a declared-but-empty <PREFIX>_PASS as a blank password', () => {
    const declared = new Set(['QA_BXU_PASS'])
    const { accounts, errors } = resolveAccounts(['QA_BXU'], { QA_BXU_USER: 'bxu' }, 'https://d', { declared })
    expect(errors).toEqual([])
    expect(accounts[0]).toMatchObject({ prefix: 'QA_BXU', user: 'bxu', pass: '' })
  })

  it('still reports an undeclared <PREFIX>_PASS as missing', () => {
    const { errors } = resolveAccounts(['QA_BXU'], { QA_BXU_USER: 'bxu' }, 'https://d', { declared: new Set() })
    expect(errors).toEqual(['QA_BXU: missing QA_BXU_PASS'])
  })
})

describe('applyBypassExemption', () => {
  const grants = [{ id: '16', name: 'Bypass all object security access checks', projectIds: ['P'] }]
  const results = [
    { account: 'QA_A', user: 'a', verdict: 'rejected', grants },
    { account: 'QA_B', user: 'b', verdict: 'rejected', grants },
    { account: 'QA_C', user: 'c', verdict: 'allowed', grants: [] },
    { account: 'QA_D', user: 'd', verdict: 'error', grants: [], error: 'login failed: HTTP 401' },
  ]

  it('allows only the declared prefixes, keeps their grants, and records the reason', () => {
    const out = applyBypassExemption(results, { prefixes: ['QA_A', 'QA_D'], reason: 'BCFR-6784 TC-04 bypass control' })
    expect(out[0]).toEqual({ ...results[0], verdict: 'allowed-bypass', reason: 'BCFR-6784 TC-04 bypass control' })
    expect(out[1]).toEqual(results[1])
    expect(out[2]).toEqual(results[2])
    expect(out[3]).toEqual(results[3])
  })

  it('returns the input unchanged without mutating it when nothing is declared', () => {
    const copy = structuredClone(results)
    expect(applyBypassExemption(results, { prefixes: [], reason: '' })).toEqual(copy)
    expect(results).toEqual(copy)
  })
})

describe('runAccountGate', () => {
  let lib
  beforeAll(async () => { lib = await startFakeLibrary() })
  afterAll(() => new Promise((r) => lib.server.close(r)))

  const account = (prefix, user, pass) => ({ prefix, url: lib.url, user, pass })

  it('rejects the bypass account, allows the clean one, and logs both out', async () => {
    const results = await runAccountGate({
      accounts: [account('QA_LANE_1', 'bypass', 'pw-b'), account('QA_LANE_2', 'clean', 'pw-c')],
    })
    expect(results.map((r) => [r.account, r.user, r.verdict])).toEqual([
      ['QA_LANE_1', 'bypass', 'rejected'],
      ['QA_LANE_2', 'clean', 'allowed'],
    ])
    expect(results[0].grants.map((g) => g.id)).toEqual(['16'])
    const logouts = lib.calls.filter((c) => c.url.endsWith('/auth/logout'))
    expect(logouts).toHaveLength(2)
  })

  it('reports a failed login as an error and tries it exactly once', async () => {
    const before = lib.calls.filter((c) => c.url.endsWith('/auth/login')).length
    const [result] = await runAccountGate({ accounts: [account('QA_LANE_3', 'clean', 'wrong')] })
    expect(result.verdict).toBe('error')
    expect(result.error).toMatch(/login failed: HTTP 401/)
    expect(result.error).not.toContain('wrong')
    const after = lib.calls.filter((c) => c.url.endsWith('/auth/login')).length
    expect(after - before).toBe(1)
  })

  it('reports an unreachable server as an error', async () => {
    const closed = createServer()
    await new Promise((r) => closed.listen(0, '127.0.0.1', r))
    const { port } = closed.address()
    await new Promise((r) => closed.close(r))
    const [result] = await runAccountGate({
      accounts: [{ prefix: 'QA_LANE_4', url: `http://127.0.0.1:${port}/MicroStrategyLibrary`, user: 'x', pass: 'y' }],
    })
    expect(result.verdict).toBe('error')
    expect(result.error).toMatch(/ECONNREFUSED/)
  })
})
