import { describe, expect, it } from 'vitest'
import { fetchPortalPlan, parseViewPlanLink } from '../../lib/evidence/portal.mjs'

const ALLOWED = ['http://127.0.0.1:4173']
const NOW = () => '2026-09-01T00:00:00.000Z'
const PLAN = '# QA Plan\n## Scenario: login\n'

const recordingFetch = (handler) => {
  const calls = []
  const fetch = async (url, init = {}) => {
    const method = init.method ?? 'GET'
    if (method !== 'GET') throw new Error(`non-GET not allowed: ${method}`)
    calls.push({ url: String(url), method, headers: init.headers ?? {} })
    return handler({ url: String(url), method, headers: init.headers ?? {} })
  }
  return { fetch, calls }
}

describe('portal markdown client', () => {
  it('EVD-02 fetches GET markdown API for an allowlisted plan view link', async () => {
    const parsed = parseViewPlanLink('http://127.0.0.1:4173/view?key=BCIN-1')
    const { fetch, calls } = recordingFetch(async () => ({
      ok: true,
      status: 200,
      text: async () => PLAN,
    }))
    const result = await fetchPortalPlan({
      origin: parsed.origin,
      key: parsed.key,
      fetch,
      allowedOrigins: ALLOWED,
      now: NOW,
    })
    expect(calls).toEqual([
      { url: 'http://127.0.0.1:4173/api/plan?key=BCIN-1', method: 'GET', headers: {} },
    ])
    expect(result.identity.kind).toBe('portal')
    expect(result.identity.origin).toBe('http://127.0.0.1:4173')
    expect(result.identity.id).toBe('BCIN-1')
    expect(result.identity.version).not.toBe('latest')
    expect(result.identity.availableAt).toBeNull()
    expect(result.identity.digest).toMatch(/^[a-f0-9]{64}$/)
    expect(result.text).toBe(PLAN)
    expect(result.completeness.status).toBe('complete')
  })

  it('EVD-02 rejects off-origin, path traversal, and Authorization headers', async () => {
    const { fetch, calls } = recordingFetch(async () => {
      throw new Error('fetch should not run')
    })
    await expect(fetchPortalPlan({
      origin: 'https://evil.example',
      key: 'BCIN-1',
      fetch,
      allowedOrigins: ALLOWED,
      now: NOW,
    })).rejects.toThrow(/origin/i)
    await expect(fetchPortalPlan({
      origin: 'http://127.0.0.1:4173',
      key: '../etc/passwd',
      fetch,
      allowedOrigins: ALLOWED,
      now: NOW,
    })).rejects.toThrow(/traversal/i)
    await expect(fetchPortalPlan({
      origin: 'http://127.0.0.1:4173',
      key: 'BCIN-1',
      fetch,
      allowedOrigins: ALLOWED,
      now: NOW,
      headers: { Authorization: 'Bearer secret-token' },
    })).rejects.toThrow(/credential|authorization/i)
    expect(calls).toEqual([])
  })

  it('EVD-09 does not set availableAt from mtime or retrieval', async () => {
    const { fetch } = recordingFetch(async () => ({
      ok: true,
      status: 200,
      text: async () => PLAN,
    }))
    const result = await fetchPortalPlan({
      origin: 'http://127.0.0.1:4173',
      key: 'BCIN-1',
      fetch,
      allowedOrigins: ALLOWED,
      now: NOW,
      mtime: '2026-08-20T00:00:00.000Z',
    })
    expect(result.identity.availableAt).toBeNull()
    expect(result.identity.retrievedAt).toBe('2026-09-01T00:00:00.000Z')
    expect(result.mtime).toBe('2026-08-20T00:00:00.000Z')
  })
})
