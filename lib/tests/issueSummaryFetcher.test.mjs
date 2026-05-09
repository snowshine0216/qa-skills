import { describe, it, expect, vi, afterEach } from 'vitest'
import { fetchIssueSummary } from '../jira/issueSummaryFetcher.mjs'

const ENV = {
  baseUrl: 'https://example.atlassian.net',
  email: 'tester@example.com',
  apiToken: 'token',
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('fetchIssueSummary', () => {
  it('returns the summary string for a 200 response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ fields: { summary: 'Open Personal View in Library' } }),
    }))
    const result = await fetchIssueSummary('BCDA-9155', ENV)
    expect(result).toBe('Open Personal View in Library')
  })

  it('returns null on 404', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }))
    const result = await fetchIssueSummary('BCDA-9999', ENV)
    expect(result).toBeNull()
  })

  it('returns null on network error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')))
    const result = await fetchIssueSummary('BCDA-9155', ENV)
    expect(result).toBeNull()
  })

  it('returns null when env is missing baseUrl', async () => {
    const result = await fetchIssueSummary('BCDA-9155', { email: 'x', apiToken: 'y' })
    expect(result).toBeNull()
  })

  it('returns null when env is missing apiToken', async () => {
    const result = await fetchIssueSummary('BCDA-9155', { baseUrl: 'x', email: 'y' })
    expect(result).toBeNull()
  })

  it('returns null when issue payload has no summary field', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ fields: {} }),
    }))
    const result = await fetchIssueSummary('BCDA-9155', ENV)
    expect(result).toBeNull()
  })
})
