import { it, expect } from 'vitest'
import { verificationDefinitions, RTT_QUERY_POLICY } from '../../../lib/rtt/verification/query.mjs'
import { verificationRequest } from '../../../lib/rtt/verification/transport.mjs'
import { definitionsFor, AI_VERIFY_SOURCE_IDS } from '../../../lib/sources/definitions.mjs'

const full = definitionsFor(AI_VERIFY_SOURCE_IDS.map(sourceId => ({ sourceId })))
// Shanghai 2026-10-22 00:00 = 2026-10-21T16:00Z = New York 12:00 (EDT).
const window = { start: '2026-10-21T16:00:00.000Z', end: '2026-11-04T16:00:00.000Z' }

it('M1 bounds every RTT query by the Sync start as New York wall time', () => {
  const bounded = verificationDefinitions({ window })
  expect(bounded.map(definition => definition.query)).toEqual([
    'labels in (ai-verify-pass, ai-fix-confirmation) AND updated >= "2026-10-21 12:00" ORDER BY created ASC',
    'labels = ai-verify-failed AND updated >= "2026-10-21 12:00" ORDER BY created ASC',
    'labels = ai-verify-blocked AND updated >= "2026-10-21 12:00" ORDER BY created ASC',
  ])
  expect(bounded.map(definition => definition.fields)).toEqual(full.map(definition => definition.fields))
  expect(bounded.every(definition => definition.queryPolicy === RTT_QUERY_POLICY)).toBe(true)
  expect(JSON.parse(JSON.stringify(bounded))).toEqual(bounded)
})

it('M1 keeps the full read for Backfill', () => {
  const backfill = verificationDefinitions({ window, backfill: true })
  expect(backfill.map(definition => definition.query)).toEqual(full.map(definition => definition.query))
  expect(backfill.every(definition => definition.queryPolicy === 'backfill')).toBe(true)
})

it('M1 transport permits the bounded server-owned searches and nothing looser', async () => {
  const calls = []
  const request = verificationRequest(async (_config, _method, _path, body) => { calls.push(body.jql); return {} })
  const [pass] = verificationDefinitions({ window })
  const body = { jql: pass.query, fields: pass.fields, maxResults: 100 }
  await request({}, 'POST', '/rest/api/3/search/jql', body)
  for (const jql of [
    pass.query.replace('2026-10-21 12:00', '2026-10-21'),
    pass.query.replace('ORDER BY', 'OR project = SECRET ORDER BY'),
    pass.query.replace('"2026-10-21 12:00"', '"2026-10-21 12:00" OR labels = x'),
    pass.query.replace('updated >=', 'updated <='),
  ]) await expect(request({}, 'POST', '/rest/api/3/search/jql', { ...body, jql })).rejects.toThrow('READ_REQUEST_REFUSED')
  expect(calls).toEqual([pass.query])
})
