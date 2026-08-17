import { afterEach, describe, expect, it } from 'vitest'
import { createTriageServer } from '../../lib/http/server.mjs'
import { isSameOrigin } from '../../lib/http/security.mjs'
import { stubAdapter, trackingReader } from './fixtures.mjs'

const opened = []
const listen = async (options = {}) => {
  const server = await createTriageServer({ ...trackingReader(), assignmentAdapter: stubAdapter(), ...options })
  opened.push(server)
  await new Promise((resolveListen, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolveListen)
  })
  return { server, base: `http://127.0.0.1:${server.address().port}` }
}

afterEach(async () => {
  await Promise.all(opened.splice(0).map((server) => new Promise((resolveClose) => server.close(resolveClose))))
})

const post = (base, path, { headers = {}, body } = {}) =>
  fetch(`${base}${path}`, { method: 'POST', headers, body })

describe('HTTP defense in depth', () => {
  it('sets CSP and nosniff and never emits wildcard CORS', async () => {
    const { base } = await listen()
    const response = await fetch(`${base}/api/triage`)
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('content-security-policy')).toMatch(/default-src 'self'/)
    expect(response.headers.get('content-security-policy')).not.toMatch(/\*/)
    expect(response.headers.get('access-control-allow-origin')).not.toBe('*')
    expect(response.headers.get('access-control-allow-origin')).toBeNull()
  })

  it('does not require authentication on reads or mutations', async () => {
    const { base } = await listen()
    const read = await fetch(`${base}/api/operators`)
    const write = await post(base, '/api/issues/BCDA-1/assign', {
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ selectedAccountId: 'qe-1' }),
    })
    expect(read.status).toBe(200)
    expect(write.status).toBe(200)
    expect(read.headers.get('www-authenticate')).toBeNull()
    expect(write.headers.get('www-authenticate')).toBeNull()
  })

  it('rejects mutation bodies over 16 KiB and non-JSON content types', async () => {
    const { base } = await listen()
    const oversized = await post(base, '/api/issues/BCDA-1/assign', {
      headers: { 'content-type': 'application/json' },
      body: 'x'.repeat(16385),
    })
    const wrongType = await post(base, '/api/issues/BCDA-1/assign', {
      headers: { 'content-type': 'text/plain' },
      body: '{"selectedAccountId":"qe-1"}',
    })
    const missingType = await post(base, '/api/issues/BCDA-1/assign', {
      body: '{"selectedAccountId":"qe-1"}',
    })
    expect(oversized.status).toBe(413)
    expect(wrongType.status).toBe(415)
    expect(missingType.status).toBe(415)
    expect((await oversized.json()).error).toBe('payload_too_large')
  })

  it('requires same-origin Origin when the header is present', async () => {
    const { base, server } = await listen()
    const host = `127.0.0.1:${server.address().port}`
    const ok = await post(base, '/api/issues/BCDA-1/assign', {
      headers: { 'content-type': 'application/json', origin: `http://${host}` },
      body: JSON.stringify({ selectedAccountId: 'qe-1' }),
    })
    const denied = await post(base, '/api/issues/BCDA-1/repair-assignment-comment', {
      headers: { 'content-type': 'application/json', origin: 'http://evil.test' },
      body: JSON.stringify({ commandId: 'cmd-1' }),
    })
    expect(ok.status).toBe(200)
    expect(denied.status).toBe(403)
    expect((await denied.json()).error).toBe('invalid_origin')
  })

  it('accepts a matching IPv4 Origin and Host', () => {
    expect(isSameOrigin('http://192.0.2.10:4319', '192.0.2.10:4319')).toBe(true)
  })

  it('rejects a loopback Origin against another IPv4 Host', () => {
    expect(isSameOrigin('http://127.0.0.1:4319', '192.0.2.10:4319')).toBe(false)
  })

  it('returns bounded safe errors without stacks or secrets', async () => {
    const adapter = stubAdapter({
      assign: async () => {
        throw new Error('Jira token=secret-token stack at http.ts:12')
      },
    })
    const { base } = await listen({ assignmentAdapter: adapter })
    const response = await post(base, '/api/issues/BCDA-1/assign', {
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ selectedAccountId: 'qe-1' }),
    })
    const payload = await response.text()
    expect(response.status).toBe(500)
    expect(payload).not.toMatch(/secret-token|http\.ts:12|stack/i)
    expect(JSON.parse(payload)).toEqual({ error: 'internal_error' })
  })
})
