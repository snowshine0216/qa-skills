import { it, expect } from 'vitest'
import { rmSync } from 'node:fs'
import { readRttSource } from '../../../lib/dashboard/rtt/evidence.mjs'
import { captureRtt } from '../../../lib/dashboard/rtt/capability.mjs'
import { primaryRequest } from '../../../lib/dashboard/sync/contract.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { RTT_QUERY_POLICY } from '../../../lib/rtt/verification/query.mjs'
import { fixture, site } from './fixtures/provider.mjs'

const window = calendarRange('2026-10-22', '2026-11-04')
const liveRtt = () => {
  const jql = []
  return { jql, rtt: { mode: 'live', site, request: async (_config, method, _path, body) => {
    if (method === 'POST') jql.push(body.jql)
    return { issues: [] }
  } } }
}
const read = (f, rtt, request) => readRttSource({ root: f.root, rtt, captured: captureRtt(rtt), request,
  clock: () => '2026-11-04T04:00:00Z' })

it('M1 a live Sync reads only issues updated since the Sync start (New York wall time)', async () => {
  const f = fixture(), { jql, rtt } = liveRtt()
  try {
    const result = await read(f, rtt, { window })
    expect(jql).toEqual([
      'labels in (ai-verify-pass, ai-fix-confirmation) AND updated >= "2026-10-21 12:00" ORDER BY created ASC',
      'labels = ai-verify-failed AND updated >= "2026-10-21 12:00" ORDER BY created ASC',
      'labels = ai-verify-blocked AND updated >= "2026-10-21 12:00" ORDER BY created ASC'])
    expect(result.receipt.actualScope.definitions.map(definition => definition.query)).toEqual(jql)
    expect(result.source.rttEvidence.sources.map(source => source.query)).toEqual(jql)
    expect(result.receipt.queryPolicy).toBe(RTT_QUERY_POLICY)
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})

it('M1 Backfill keeps the full labelled read', async () => {
  const f = fixture(), { jql, rtt } = liveRtt()
  try {
    const result = await read(f, rtt, { window, backfill: true })
    expect(jql).toEqual(['labels in (ai-verify-pass, ai-fix-confirmation) ORDER BY created ASC',
      'labels = ai-verify-failed ORDER BY created ASC', 'labels = ai-verify-blocked ORDER BY created ASC'])
    expect(result.receipt.queryPolicy).toBe('backfill')
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})

it('M1 the live capability fingerprint names the query policy; a retained replay keeps its recorded queries', () => {
  const { rtt } = liveRtt()
  expect(captureRtt(rtt).descriptor.queryPolicy).toBe(RTT_QUERY_POLICY)
  const replay = captureRtt(fixture().rtt).descriptor
  expect(replay).not.toHaveProperty('queryPolicy')
  expect(captureRtt(rtt).fingerprint).not.toBe(captureRtt({ ...rtt, mode: 'replay' }).fingerprint)
})

it('M1 a Sync request carries Backfill only as an explicit boolean', () => {
  const base = { mutationId: 'm1', syncStart: '2026-10-22', syncEnd: '2026-11-04' }
  expect(primaryRequest(base)).not.toHaveProperty('backfill')
  expect(primaryRequest({ ...base, backfill: true })).toMatchObject({ backfill: true })
  expect(primaryRequest({ ...base, backfill: false })).not.toHaveProperty('backfill')
  expect(() => primaryRequest({ ...base, backfill: 'yes' })).toThrow('INVALID_SYNC_REQUEST')
})
