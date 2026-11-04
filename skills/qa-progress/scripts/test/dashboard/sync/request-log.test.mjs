import { describe, expect, it } from 'vitest'
import { requestSummary, timedGithub, timedJiraRequest } from '../../../lib/dashboard/sync/request-log.mjs'

const stepping = step => { let at = 0; return () => { at += step; return at } }

describe('timedJiraRequest (M3: one timing log for every provider read)', () => {
  it('records index, method, path, start, duration, ok, status and code for each call', async () => {
    const calls = []
    const request = async (_config, method, path, body) => {
      calls.push([method, path, body])
      if (path.includes('fail')) throw Object.assign(new Error('denied'), { status: 403, type: 'READ_DENIED' })
      return { ok: true }
    }
    const timed = timedJiraRequest(request, stepping(10))
    expect(await timed.request(null, 'POST', '/rest/api/3/search/jql', { jql: 'x' })).toEqual({ ok: true })
    await expect(timed.request(null, 'GET', '/rest/api/3/fail', null)).rejects.toThrow('denied')
    expect(calls).toHaveLength(2)
    expect(timed.log()).toEqual([
      { index: 0, method: 'POST', path: '/rest/api/3/search/jql', startedMs: 10, durationMs: 10, ok: true, status: null, code: null },
      { index: 1, method: 'GET', path: '/rest/api/3/fail', startedMs: 30, durationMs: 10, ok: false, status: 403, code: 'READ_DENIED' },
    ])
  })

  it('returns a copy of the log so callers cannot change it', async () => {
    const timed = timedJiraRequest(async () => ({}), stepping(1))
    await timed.request(null, 'GET', '/a')
    timed.log().push({ forged: true })
    expect(timed.log()).toHaveLength(1)
  })

  it('passes a missing request through as null so an unavailable source stays unavailable', () => {
    expect(timedJiraRequest(null).request).toBeNull()
  })
})

describe('timedGithub', () => {
  it('logs search pages and pull detail reads as GETs with their paths', async () => {
    const searchPage = Object.assign(async ({ page }) => ({ page }), {
      pullDetail: async number => { if (number === 2) throw Object.assign(new Error('gone'), { status: 404 }); return { number } } })
    const timed = timedGithub(searchPage, stepping(5))
    expect(await timed.searchPage({ query: 'repo:a/b is:pr', page: 1, perPage: 100 })).toEqual({ page: 1 })
    expect(await timed.searchPage.pullDetail(1)).toEqual({ number: 1 })
    await expect(timed.searchPage.pullDetail(2)).rejects.toThrow('gone')
    expect(timed.log().map(({ method, path, ok, status, code }) => [method, path, ok, status, code])).toEqual([
      ['GET', 'search/issues?page=1&per_page=100', true, null, null],
      ['GET', 'pulls/1', true, null, null],
      ['GET', 'pulls/2', false, 404, 'READ_FAILURE'],
    ])
  })
})

describe('requestSummary', () => {
  it('counts requests and failures and reports the slowest and total time', () => {
    expect(requestSummary([{ ok: true, durationMs: 5 }, { ok: false, durationMs: 40 }, { ok: true, durationMs: 1 }]))
      .toEqual({ count: 3, failed: 1, slowestMs: 40, totalMs: 46 })
    expect(requestSummary([])).toEqual({ count: 0, failed: 0, slowestMs: 0, totalMs: 0 })
  })
})
