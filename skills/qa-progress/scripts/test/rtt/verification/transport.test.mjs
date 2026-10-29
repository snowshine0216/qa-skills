import { it, expect } from 'vitest'
import { verificationRequest, replayVerificationRequest, liveVerificationRequest } from '../../../lib/rtt/verification/transport.mjs'
import { definitionsFor, AI_VERIFY_SOURCE_IDS } from '../../../lib/sources/definitions.mjs'

it('C17 permits only exact server-owned searches and finite GET comment/history paths', async () => {
  const calls = []
  const request = verificationRequest(async (_config, method, path, body) => { calls.push({ method, path, body }); return {} })
  const definition = definitionsFor([{ sourceId: AI_VERIFY_SOURCE_IDS[0] }])[0]
  const body = { jql: definition.query, fields: definition.fields, maxResults: 100 }
  await request({}, 'POST', '/rest/api/3/search/jql', body)
  await request({}, 'GET', '/rest/api/3/issue/BCIN-42/comment?startAt=100&maxResults=100')
  await request({}, 'GET', '/rest/api/3/issue/BCIN-42/changelog?startAt=0&maxResults=100')
  for (const [method, path, payload] of [
    ['PUT', '/rest/api/3/issue/BCIN-42', {}], ['POST', '/rest/api/3/issue/BCIN-42/comment', {}],
    ['GET', '/rest/api/3/issue/BCIN-42/comment?startAt=-1&maxResults=100'],
    ['GET', '/rest/api/3/issue/BCIN-42/comment?startAt=0&maxResults=0'],
    ['GET', '/rest/api/3/issue/BCIN-42/comment?startAt=0&maxResults=100&token=secret'],
    ['POST', '/rest/api/3/search/jql', { ...body, jql: 'arbitrary query' }],
    ['POST', '/rest/api/3/search/jql', { ...body, fields: ['*all'] }],
    ['POST', '/rest/api/3/search/jql', { ...body, expand: 'secrets' }],
  ]) await expect(request({}, method, path, payload)).rejects.toThrow('READ_REQUEST_REFUSED')
  expect(calls).toHaveLength(3)
})

it('C17/C19 replays existing search packages and scoped finite comment pages, with no writes', async () => {
  const definition = definitionsFor([{ sourceId: 'ai-verify-pass' }])[0]
  const retained = { schema: 'qa-progress-source-package/v1', search: [{ jql: definition.query,
    pages: [{ token: null, response: { issues: [] } }] }], comments: { 'BCIN-42': { pages: [
      { startAt: 0, response: { startAt: 0, total: 1, comments: [{ id: '1', body: 'ai-verify: pass' }] } },
    ] } } }
  const request = replayVerificationRequest(retained)
  expect(await request({}, 'POST', '/rest/api/3/search/jql', { jql: definition.query, fields: definition.fields, maxResults: 100 })).toEqual({ issues: [] })
  expect((await request({}, 'GET', '/rest/api/3/issue/BCIN-42/comment?startAt=0&maxResults=100')).comments[0].id).toBe('1')
  await expect(request({}, 'GET', '/rest/api/3/issue/BCIN-99/comment?startAt=0&maxResults=100')).rejects.toThrow('REPLAY_PAGE_UNAVAILABLE')
  expect(liveVerificationRequest(() => { throw new Error('credential missing') })).toBeNull()
  expect(liveVerificationRequest(() => ({ baseUrl: 'https://elsewhere.atlassian.net', token: 'never logged' }))).toBeNull()
})
