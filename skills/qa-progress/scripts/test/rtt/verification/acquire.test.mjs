import { describe, it, expect } from 'vitest'
import { readVerificationEvidence } from '../../../lib/rtt/verification/acquire.mjs'
import { projectVerificationEvidence } from '../../../lib/rtt/verification/project.mjs'

const comment = (id, body = 'ai-verify: pass', created = '2026-10-27T10:00:00+0800') => ({ id, body, created })
const issue = { id: '42', key: 'OLD-1', self: 'https://strategyagile.atlassian.net/rest/api/3/issue/42',
  fields: { labels: ['ai-verify-pass', 'ai-fix-confirmation'], created: '2026-09-01',
    comment: { startAt: 0, total: 1, comments: [comment('c1')] } } }
const clock = () => '2026-10-29T10:00:00Z'

it('C01 reads every source/page, retains overlap and September-created membership', async () => {
  const calls = []
  const request = async (_config, method, path, body) => {
    calls.push({ method, path, body })
    if (method === 'GET') return { startAt: 0, total: 0, values: [] }
    return body.nextPageToken ? { issues: [issue] } : { issues: [issue], nextPageToken: 'next' }
  }
  const evidence = await readVerificationEvidence({ request, clock })
  expect(evidence.sources.map(source => [source.sourceId, source.search.pages.length, source.search.terminalReached]))
    .toEqual([['ai-verify-pass', 2, true], ['ai-verify-failed', 2, true], ['ai-verify-blocked', 2, true]])
  expect(evidence.observations).toHaveLength(6)
  expect(evidence.observations[0].comments.entries).toEqual([comment('c1')])
  expect(calls.filter(call => call.method === 'POST')).toHaveLength(6)
  expect(calls.filter(call => call.method === 'POST').every(call => !call.body.jql.includes('created >='))).toBe(true)
})

it('C03 fetches truncated inline comments through the final 101st comment', async () => {
  const pageIssue = { ...issue, fields: { ...issue.fields, comment: { startAt: 0, total: 101, comments: [comment('c0')] } } }
  const calls = []
  const request = async (_config, method, path, body) => {
    calls.push({ method, path, body })
    if (method === 'POST') return { issues: body.jql.includes('labels in') ? [pageIssue] : [] }
    if (path.includes('/changelog')) return { startAt: 0, total: 0, values: [] }
    const startAt = Number(new URL('https://test' + path).searchParams.get('startAt'))
    return { startAt, total: 101, comments: startAt === 0
      ? Array.from({ length: 100 }, (_, n) => comment('c' + n, 'unrelated'))
      : [comment('c100', 'ai-verify: pass not-reproducible — final')] }
  }
  const result = await readVerificationEvidence({ request, clock })
  expect(result.observations[0].comments.entries.at(-1).id).toBe('c100')
  expect(projectVerificationEvidence(result).events[0]).toMatchObject({ code: 'not-reproducible', eventTime: '2026-10-27T02:00:00.000Z' })
  expect(result.observations[0].comments.terminalReached).toBe(true)
  expect(result.observations[0].comments.pages).toHaveLength(2)
  expect(calls.filter(call => call.path.includes('/comment?')).map(call => call.method)).toEqual(['GET', 'GET'])
})

it.each(['repeat', 'error', 'malformed', 'invalid-token'])('C02 qualifies %s search while retaining independently read facts', async failure => {
  let searchRequests = 0
  const request = async (_config, method, path, body) => {
    if (method === 'GET') return { startAt: 0, total: 0, values: [] }
    if (!body.jql.includes('labels in')) return { issues: [issue] }
    if (++searchRequests > 2) throw new Error('TEST_REQUEST_BOUND')
    if (!body.nextPageToken) return { issues: [issue], nextPageToken: 'next' }
    if (failure === 'error') throw Object.assign(new Error('not logged'), { status: 503 })
    if (failure === 'malformed') return { issues: null }
    if (failure === 'invalid-token') return { issues: [issue], nextPageToken: {} }
    return { issues: [issue], nextPageToken: 'next' }
  }
  const result = await readVerificationEvidence({ request, clock })
  expect(result.sources[0].search.terminalReached).toBe(false)
  expect(result.sources[0].search.status).not.toBe('complete')
  expect(result.sources.slice(1).every(source => source.search.terminalReached)).toBe(true)
  expect(result.observations.some(item => item.issue.id === '42')).toBe(true)
  expect(searchRequests).toBeLessThanOrEqual(2)
})

it('C16 terminal zero-result reads remain current membership with historical/permission gaps', async () => {
  const evidence = await readVerificationEvidence({ request: async () => ({ issues: [] }), clock })
  expect(evidence.observations).toEqual([])
  expect(evidence.coverage.historicalCoverage).toBe('partial')
  expect(evidence.coverage.gaps.map(gap => gap.code)).toContain('current-state-only')
  expect(evidence.coverage.completeEmpty).toBe(false)
  expect(evidence.sources.every(source => source.search.terminalReached)).toBe(true)
})

it('C18 replay separates original observation/cutoff from fresh local read clocks', async () => {
  const request = async (_config, method) => method === 'POST' ? { issues: [issue] } : { startAt: 0, total: 0, values: [] }
  const evidence = await readVerificationEvidence({ request, clock, mode: 'replay',
    observedAt: '2026-10-27T12:00:00Z', knowledgeCutoff: '2026-10-27T13:00:00Z' })
  expect(evidence.readAt).toBe(clock())
  expect(evidence.observations[0].observedAt).toBe('2026-10-27T12:00:00Z')
  expect(evidence.knowledgeCutoff).toBe('2026-10-27T13:00:00Z')
  const legacy = await readVerificationEvidence({ request, clock, mode: 'replay' })
  expect(legacy.observations[0].observedAt).toBeNull()
  expect(legacy.observations[0].comments.entries[0].created).toBe('2026-10-27T10:00:00+0800')
  expect(evidence.requests.every(call => call.method === 'POST' || (call.method === 'GET' && call.path.includes('/changelog?')))).toBe(true)
})

it('C16 missing configuration is unavailable, never a successful empty population', async () => {
  const evidence = await readVerificationEvidence({ request: null, clock })
  expect(evidence.sources.every(source => source.search.status === 'unavailable')).toBe(true)
  expect(evidence.coverage.completeEmpty).toBe(false)
})

it('C02/C10 malformed members do not abort independent issue evidence and retain quarantine ordinals', async () => {
  const request = async (_config, method, _path, body) => method === 'GET' ? { startAt: 0, total: 0, values: [] }
    : { issues: body.jql.includes('labels in') ? [null, { id: '99' }, issue] : [] }
  const result = await readVerificationEvidence({ request, clock })
  expect(result.observations.map(item => item.issue.id)).toEqual(['42'])
  expect(result.sources[0].rejectedMembers.map(member => member.index)).toEqual([0, 1])
  expect(result.sources[0].search.issues).toHaveLength(3)
})

it('C03/C04 malformed complete-looking inline comments require a real qualified GET', async () => {
  const invalid = { ...issue, fields: { ...issue.fields, comment: { startAt: 0, total: 1, comments: [null] } } }
  const request = async (_config, method, path, body) => {
    if (method === 'POST') return { issues: body.jql.includes('labels in') ? [invalid] : [] }
    if (path.includes('/comment?')) throw Object.assign(new Error('unavailable'), { status: 503 })
    return { startAt: 0, total: 0, values: [] }
  }
  const result = await readVerificationEvidence({ request, clock })
  expect(result.observations[0].comments.terminalReached).toBe(false)
  expect(result.observations[0].comments.mode).toBe('get')
  expect(result.requests.some(call => call.path.includes('/comment?'))).toBe(true)
})

it('C02 existing empty-string terminal token stays compatible', async () => {
  const evidence = await readVerificationEvidence({ request: async () => ({ issues: [], nextPageToken: '' }), clock })
  expect(evidence.sources.every(source => source.search.terminalReached)).toBe(true)
})
