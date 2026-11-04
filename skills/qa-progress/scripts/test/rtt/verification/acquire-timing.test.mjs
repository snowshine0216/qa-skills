import { expect, it } from 'vitest'
import { readVerificationEvidence } from '../../../lib/rtt/verification/acquire.mjs'

const clock = () => '2026-11-04T01:00:00Z'
const stepping = (step = 5) => { let at = 1000; return () => { at += step; return at } }

it('times every provider request, including the one that failed, beside (not inside) the sealed request log', async () => {
  const request = async (_config, method, _path, body) => {
    if (method === 'GET') return { startAt: 0, total: 0, values: [] }
    if (body.jql.includes('ai-verify-failed')) throw Object.assign(new Error('limited'), { status: 429, type: 'RATE_LIMITED' })
    return { issues: [] }
  }
  const evidence = await readVerificationEvidence({ request, clock, now: stepping() })
  expect(evidence.timings).toHaveLength(evidence.requests.length)
  expect(evidence.timings.map(entry => [entry.method, entry.ok, entry.status])).toEqual([
    ['POST', true, null], ['POST', false, 429], ['POST', true, null]])
  expect(evidence.timings[1]).toMatchObject({ index: 1, path: '/rest/api/3/search/jql', code: 'RATE_LIMITED', durationMs: 5 })
  expect(evidence.timings.every(entry => entry.startedMs >= 0 && entry.durationMs >= 0)).toBe(true)
  for (const entry of evidence.requests) {
    expect(Object.keys(entry).filter(key => !['method', 'path', 'requestSha256', 'responseSha256', 'error'].includes(key))).toEqual([])
  }
})

it('reports request start offsets from the beginning of the read', async () => {
  const request = async (_config, method) => method === 'GET' ? { startAt: 0, total: 0, values: [] } : { issues: [] }
  const evidence = await readVerificationEvidence({ request, clock, now: stepping(10) })
  expect(evidence.timings.map(entry => entry.startedMs)).toEqual([10, 30, 50])
})
