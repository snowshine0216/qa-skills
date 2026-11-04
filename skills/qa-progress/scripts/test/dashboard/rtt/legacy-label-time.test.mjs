import { it, expect } from 'vitest'
import { rmSync } from 'node:fs'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { calendarRtt } from '../../../lib/dashboard/calendar/rtt.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { digest } from '../../../lib/dashboard/sync/contract.mjs'
import { post, settled, startRequest } from '../sync/fixtures/local.mjs'
import { fixture, providerPackage, site } from './fixtures/provider.mjs'

// D5: a legacy `ai-fix-confirmation` pass is timed by its "Verified fixed…" comment (New York evening
// 2026-10-21 20:49 = Shanghai morning 2026-10-22 08:49); the changelog label add is corroborating trace.
const verified = { id: '1056712', created: '2026-10-21T20:49:21.089-0400',
  body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Verified fixed on build 11.6.1100.00326.' }] }] } }
const legacyIssue = { id: '42', key: 'CGWS-9808', self: `https://${site}/rest/api/3/issue/42`,
  fields: { labels: ['ai-discovered', 'ai-fix-confirmation'], comment: { startAt: 0, total: 1, comments: [verified] } } }
const legacyPackage = () => ({ ...providerPackage([legacyIssue]), changelog: { 'CGWS-9808': { startAt: 0, total: 1, values: [
  { id: '3651211', created: '2026-10-21T20:49:28.775-0400',
    items: [{ field: 'labels', fromString: 'ai-discovered', toString: 'ai-discovered ai-fix-confirmation' }] },
] } } })
const labelEventId = `rtt:${site}:42:comment:1056712`

async function synced(run) {
  const f = fixture(legacyPackage())
  const { server, url } = await startServer({ ...f, port: 0, sync: { rtt: f.rtt } })
  try {
    await post(url, '/api/sync-attempts', startRequest({ sourceIds: ['jira-rtt-verification'] }))
    const [attempt] = await settled(url)
    expect(attempt.state).toBe('succeeded')
    return await run({ f, url })
  } finally { await new Promise(resolve => server.close(resolve)); rmSync(f.root, { recursive: true, force: true }) }
}

it('D5 legacy pass appears on its Shanghai day after a replayed Sync', () => synced(async ({ url }) => {
  const records = await (await fetch(`${url}/api/records`)).json()
  expect(records.records.map(record => record.id)).toEqual([labelEventId])
  const calendar = await (await fetch(`${url}/api/calendar?start=2026-10-21&end=2026-10-22`)).json()
  expect(calendar.days.map(day => [day.date, day.rtt.components.passed, day.rtt.recordIds])).toEqual([
    ['2026-10-21', 0, []], ['2026-10-22', 1, [labelEventId]]])
  expect(calendar.span.rtt).toMatchObject({ retainedCount: 1, numerator: 1, denominator: 1 })
  expect(calendar.untimed).toEqual([])
}))

it('D1 heals a record minted as rtt:unproven:<observation digest> before the label clock existed', () => synced(({ f }) => {
  const evidence = readCalendarEvidence({ dbPath: f.appDbPath })
  const [observation] = evidence.sources[0].envelope.rttEvidence.observations
  const minted = `rtt:unproven:${digest(observation)}`
  const premint = record => ({ ...record, id: minted,
    sourceRevisions: record.sourceRevisions.map(revision => ({ ...revision, item: { ...revision.item, id: minted, eventTime: null } })) })
  const rtt = calendarRtt({ records: evidence.records.map(premint), sources: evidence.sources,
    range: calendarRange('2026-10-21', '2026-10-22') })
  expect(rtt.days.map(day => [day.date, day.rtt.components.passed])).toEqual([['2026-10-21', 0], ['2026-10-22', 1]])
  expect(rtt.days[1].rtt.recordIds).toEqual([minted])
  expect(rtt.untimed).toEqual([])
}))

it('D1 rebinding never crosses observations: a different digest stays unbound and untimed', () => synced(({ f }) => {
  const evidence = readCalendarEvidence({ dbPath: f.appDbPath })
  const stranger = 'rtt:unproven:' + '0'.repeat(64)
  const records = evidence.records.map(record => ({ ...record, id: stranger,
    sourceRevisions: record.sourceRevisions.map(revision => ({ ...revision, item: { ...revision.item, id: stranger, eventTime: null } })) }))
  const rtt = calendarRtt({ records, sources: evidence.sources, range: calendarRange('2026-10-21', '2026-10-22') })
  expect(rtt.days.map(day => day.rtt.components.passed)).toEqual([0, 0])
}))

// M1b step 2: a store synced under M1 minted this pass as `rtt:<site>:<issue>:label-history:<historyId>`. D5 moves
// the event to its fix comment; the stored record still owns that same hash-bound observation.
const reminted = (evidence, id) => evidence.records.map(record => ({ ...record, id,
  sourceRevisions: record.sourceRevisions.map(revision => ({ ...revision, item: { ...revision.item, id } })) }))
it('M1b heals a record minted under the M1 label-history ID', () => synced(({ f }) => {
  const evidence = readCalendarEvidence({ dbPath: f.appDbPath })
  const m1Id = `rtt:${site}:42:label-history:3651211`
  const rtt = calendarRtt({ records: reminted(evidence, m1Id), sources: evidence.sources,
    range: calendarRange('2026-10-21', '2026-10-22') })
  expect(rtt.days.map(day => [day.date, day.rtt.components.passed])).toEqual([['2026-10-21', 0], ['2026-10-22', 1]])
  expect(rtt.days[1].rtt.recordIds).toEqual([m1Id])
  expect(rtt.projection.selectedIssues[0].eventId).toBe(labelEventId)
  expect(rtt.untimed).toEqual([])
}))

it('M1b never heals a label-history ID the observation does not prove', () => synced(({ f }) => {
  const evidence = readCalendarEvidence({ dbPath: f.appDbPath })
  const rtt = calendarRtt({ records: reminted(evidence, `rtt:${site}:42:label-history:9999999`), sources: evidence.sources,
    range: calendarRange('2026-10-21', '2026-10-22') })
  expect(rtt.days.map(day => day.rtt.components.passed)).toEqual([0, 0])
}))

// Step 2: older daily-report copies of the same key must not double-count against the live jira-rtt record.
const dailyCopy = (metadata, eventTime) => ({ id: '["ai-verify-pass","ai-verify","CGWS-9808",null]', stream: 'rtt',
  kind: 'ai-verify', key: 'CGWS-9808', eventTime, rawValue: 'pass', effectiveValue: 'pass', history: [],
  sourceRevisions: [{ revision: 1, sourceId: 'daily-report:daily-20261027', sourcePath: 'daily.json', sourceSha256: 'a'.repeat(64),
    item: { id: 'x', key: 'CGWS-9808', outcome: 'pass', eventTime, observedAt: '2026-10-27T09:54:08Z', metadata } }] })
it('D1 an identity-unproven legacy daily copy is excluded, so the live record counts once', () => synced(({ f }) => {
  const evidence = readCalendarEvidence({ dbPath: f.appDbPath })
  const rtt = calendarRtt({ records: [...evidence.records, dailyCopy({}, null)], sources: evidence.sources,
    range: calendarRange('2026-10-21', '2026-10-22') })
  expect(rtt.span.components).toEqual({ passed: 1, failed: 0, blocked: 0 })
  expect(rtt.projection.details.map(event => event.selection).sort()).toEqual(['identity-unproven', 'selected'])
}))

it('D1 an identity-proven competing legacy copy qualifies the issue instead of counting it twice', () => synced(({ f }) => {
  const evidence = readCalendarEvidence({ dbPath: f.appDbPath })
  const rtt = calendarRtt({ records: [...evidence.records, dailyCopy({ provider: site, issueId: '42' }, '2026-10-22T01:00:00Z')],
    sources: evidence.sources, range: calendarRange('2026-10-21', '2026-10-22') })
  expect(rtt.span.components).toEqual({ passed: 0, failed: 0, blocked: 0 })
  expect(rtt.projection.gaps.map(gap => gap.code)).toEqual(['latest-verification-unproven'])
}))
