import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  fetchIssueSummary,
  fetchIssueSummaryOutcome,
  JIRA_SUMMARY_OUTCOMES,
} from '../jira/issueSummaryFetcher.mjs'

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

// The P0.b case of the BCIN-8194 annotation set. This module returned null from
// SIX distinct points, and phase 0 filed every one of them as `no_summary` — so
// "nobody loaded .env, all three credentials are undefined" was reported in the
// exact words reserved for "this issue genuinely has no summary". BCIN-8194 has
// a summary and the machine has working credentials; both facts were discarded.
//
// Same resolution as confluenceTitleFetcher's, and deliberately the same shape:
// the function RETURNS its discrimination, the public wrapper keeps its
// `Promise<string|null>` signature, and classification stays a pure function of
// a value rather than of a stack position.
describe('fetchIssueSummaryOutcome — the six terminal states are distinguishable', () => {
  it('ok: carries the summary, the outcome and the status code', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ fields: { summary: 'Open Personal View in Library' } }),
    }))
    const result = await fetchIssueSummaryOutcome('BCDA-9155', ENV)
    expect(result.summary).toBe('Open Personal View in Library')
    expect(result.outcome).toBe(JIRA_SUMMARY_OUTCOMES.OK)
    expect(result.status).toBe(200)
  })

  it('bad_key: a missing or non-string key never reaches the network', async () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    for (const key of [null, undefined, '', 42, {}]) {
      const result = await fetchIssueSummaryOutcome(key, ENV)
      expect(result.outcome).toBe(JIRA_SUMMARY_OUTCOMES.BAD_KEY)
      expect(result.summary).toBeNull()
    }
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('missing_env: the reason NAMES the absent credentials, one by one', async () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)

    const noToken = await fetchIssueSummaryOutcome('BCDA-9155', { baseUrl: 'u', email: 'e' })
    expect(noToken.outcome).toBe(JIRA_SUMMARY_OUTCOMES.MISSING_ENV)
    expect(noToken.reason).toContain('apiToken')
    expect(noToken.reason).not.toContain('baseUrl')

    const none = await fetchIssueSummaryOutcome('BCDA-9155', {})
    expect(none.reason).toContain('baseUrl')
    expect(none.reason).toContain('email')
    expect(none.reason).toContain('apiToken')

    expect(fetchSpy).not.toHaveBeenCalled()
  })

  // The credential check runs AFTER the key check for the same reason
  // confluenceTitleFetcher validates the page id first: a malformed key is not
  // evidence about the operator's credentials, and reporting it as such sends
  // them to the wrong file.
  it('bad_key wins over missing_env — a malformed key is not a credential problem', async () => {
    const result = await fetchIssueSummaryOutcome(null, {})
    expect(result.outcome).toBe(JIRA_SUMMARY_OUTCOMES.BAD_KEY)
  })

  it('http_error: the record CARRIES THE STATUS CODE — a 401 and a 404 are different actions', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401 }))
    const result = await fetchIssueSummaryOutcome('BCDA-9155', ENV)
    expect(result.outcome).toBe(JIRA_SUMMARY_OUTCOMES.HTTP_ERROR)
    expect(result.status).toBe(401)
    expect(result.reason).toContain('401')
    expect(result.summary).toBeNull()
  })

  it('fetch_threw: the network error text survives', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')))
    const result = await fetchIssueSummaryOutcome('BCDA-9155', ENV)
    expect(result.outcome).toBe(JIRA_SUMMARY_OUTCOMES.FETCH_THREW)
    expect(result.reason).toContain('ECONNREFUSED')
  })

  it('fetch_threw: a non-Error throw is described, not stringified into nothing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue('plain string'))
    const result = await fetchIssueSummaryOutcome('BCDA-9155', ENV)
    expect(result.outcome).toBe(JIRA_SUMMARY_OUTCOMES.FETCH_THREW)
    expect(result.reason).toContain('plain string')
  })

  it('no_summary_in_body: 200 OK with no usable summary keeps the status code', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true, status: 200, json: async () => ({ fields: {} }),
    }))
    const result = await fetchIssueSummaryOutcome('BCDA-9155', ENV)
    expect(result.outcome).toBe(JIRA_SUMMARY_OUTCOMES.NO_SUMMARY_IN_BODY)
    expect(result.status).toBe(200)
    expect(result.summary).toBeNull()
  })

  it('an empty-string summary is no_summary_in_body, not ok', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true, status: 200, json: async () => ({ fields: { summary: '' } }),
    }))
    expect((await fetchIssueSummaryOutcome('BCDA-9155', ENV)).outcome)
      .toBe(JIRA_SUMMARY_OUTCOMES.NO_SUMMARY_IN_BODY)
  })

  it('a JSON parse throw is fetch_threw, not a silent no_summary', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token <') },
    }))
    const result = await fetchIssueSummaryOutcome('BCDA-9155', ENV)
    expect(result.outcome).toBe(JIRA_SUMMARY_OUTCOMES.FETCH_THREW)
    expect(result.reason).toContain('Unexpected token')
  })

  it('the six declared outcomes are each reachable, and every reason is distinct', async () => {
    const seen = new Map()
    const cases = [
      ['BCDA-9155', ENV, { ok: true, status: 200, json: async () => ({ fields: { summary: 'S' } }) }],
      [null, ENV, null],
      ['BCDA-9155', {}, null],
      ['BCDA-9155', ENV, { ok: false, status: 404 }],
      ['BCDA-9155', ENV, new Error('ETIMEDOUT')],
      ['BCDA-9155', ENV, { ok: true, status: 200, json: async () => ({ fields: {} }) }],
    ]
    for (const [key, env, stub] of cases) {
      vi.stubGlobal('fetch', stub instanceof Error
        ? vi.fn().mockRejectedValue(stub)
        : vi.fn().mockResolvedValue(stub))
      const result = await fetchIssueSummaryOutcome(key, env)
      seen.set(result.outcome, result.reason)
    }
    expect([...seen.keys()].sort()).toEqual([...Object.values(JIRA_SUMMARY_OUTCOMES)].sort())
    expect(new Set(seen.values()).size).toBe(6)
  })

  it('never throws — every path returns a value', async () => {
    vi.stubGlobal('fetch', vi.fn(() => { throw new TypeError('fetch is not a function') }))
    await expect(fetchIssueSummaryOutcome('BCDA-9155', ENV)).resolves.toMatchObject({
      outcome: JIRA_SUMMARY_OUTCOMES.FETCH_THREW,
    })
  })
})

// The negative contract: the wrapper is exactly `outcome.summary`. Every caller
// that predates the split keeps its behaviour byte-for-byte, which is what makes
// the split safe to land without touching them.
describe('fetchIssueSummary is a thin wrapper over the outcome', () => {
  const cases = [
    ['ok', { ok: true, status: 200, json: async () => ({ fields: { summary: 'S' } }) }, 'S'],
    ['http_error', { ok: false, status: 404 }, null],
    ['no_summary_in_body', { ok: true, status: 200, json: async () => ({ fields: {} }) }, null],
  ]

  it.each(cases)('%s -> %s', async (_label, stub, expected) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(stub))
    const [wrapped, outcome] = await Promise.all([
      fetchIssueSummary('BCDA-9155', ENV),
      fetchIssueSummaryOutcome('BCDA-9155', ENV),
    ])
    expect(wrapped).toBe(expected)
    expect(wrapped).toBe(outcome.summary)
  })
})
