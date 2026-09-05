import { afterEach, describe, expect, it } from 'vitest'
import { createTrendsServer } from '../../lib/http/server.mjs'
import { isSameOrigin } from '../../lib/http/security.mjs'
import { projectRecords } from '../../lib/projection/project.mjs'
import { trendsRecord } from '../projection/fixtures/record.mjs'

const opened = []
const records = [trendsRecord({ key: 'BCFR-T001' })]
const projection = projectRecords(records)

const listen = async (options = {}) => {
  const server = createTrendsServer({
    readProjection: async () => projection,
    listRecords: async () => records,
    readRecord: async () => records[0],
    ...options,
  })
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

describe('HTTP defense in depth', () => {
  it('sets CSP and nosniff and never emits wildcard CORS', async () => {
    const { base } = await listen()
    const response = await fetch(`${base}/api/manager`)
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('content-security-policy')).toMatch(/default-src 'self'/)
    expect(response.headers.get('content-security-policy')).toContain("style-src 'self'")
    expect(response.headers.get('content-security-policy')).not.toContain('unsafe-inline')
    expect(response.headers.get('content-security-policy')).not.toMatch(/\*/)
    expect(response.headers.get('access-control-allow-origin')).toBeNull()
  })

  it('accepts a matching IPv4 Origin and Host', () => {
    expect(isSameOrigin('http://192.0.2.10:4320', '192.0.2.10:4320')).toBe(true)
  })

  it('rejects a loopback Origin against another IPv4 Host', () => {
    expect(isSameOrigin('http://127.0.0.1:4320', '192.0.2.10:4320')).toBe(false)
  })

  it('returns bounded safe errors without stacks or secrets', async () => {
    const { base } = await listen({
      readProjection: async () => {
        throw new Error('Jira token=secret-token stack at http.ts:12')
      },
    })
    const response = await fetch(`${base}/api/manager`)
    const payload = await response.text()
    expect(response.status).toBe(500)
    expect(payload).not.toMatch(/secret-token|http\.ts:12|stack/i)
    expect(JSON.parse(payload)).toEqual({ error: 'internal_error' })
    expect(response.headers.get('content-security-policy')).toBeTruthy()
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('access-control-allow-origin')).toBeNull()
  })
})
