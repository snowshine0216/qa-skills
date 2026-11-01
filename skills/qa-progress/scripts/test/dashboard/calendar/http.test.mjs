import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { admitApplicationRecords, correctRetainedRecord } from '../../../lib/dashboard/record-store.mjs'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { sha256 } from '../../../lib/dashboard/source.mjs'

const cleanup = []
afterEach(async () => {
  for (const dispose of cleanup.splice(0)) await dispose()
})

const coverageNormalizer = () => ({
  schema: 'qa-progress-calendar-coverage/v1',
  claims: [{ stream: 'rtt', populationKey: 'rtt-authoritative-verification-events',
    read: 'complete', historicalCoverage: 'complete',
    window: { start: '2026-10-26T16:00:00.000Z', end: '2026-10-27T16:00:00.000Z',
      bounds: '[start,end)', timeZone: 'Asia/Shanghai' },
    observedAt: '2026-10-28T00:00:00.000Z', knowledgeCutoff: '2026-10-28T00:00:00.000Z',
    proofRefs: [{ path: 'synthetic/proof.json', sha256: 'a'.repeat(64) }], gaps: [] }],
  diagnostics: [],
})

async function fixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-calendar-http-')))
  const appDbPath = join(root, 'metrics.sqlite')
  const data = { schema: 'qa-progress-review-items/v1', sourceRef: 'retained/source.json',
    observedAt: '2026-10-28T00:00:00Z', items: [{ id: 'jira:http', key: 'SYN-HTTP',
      stream: 'rtt', kind: 'verification', outcome: 'ai-verify-pass',
      eventTime: '2026-10-27T01:00:00Z', metadata: { issueId: 'http' } }] }
  const bytes = JSON.stringify(data)
  writeFileSync(join(root, 'source.json'), bytes)
  await admitApplicationRecords({ root, dbPath: appDbPath, coverageNormalizer, sources: [
    { id: 'calendar-http', type: 'item-snapshot', path: 'source.json', sha256: sha256(bytes) },
  ] })
  const running = await startServer({ root, appDbPath, port: 0 })
  cleanup.push(() => new Promise(resolve => running.server.close(() => {
    rmSync(root, { recursive: true, force: true }); resolve()
  })))
  return { url: running.url, appDbPath }
}

async function unknownOutcomeFixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-calendar-http-unknown-')))
  const appDbPath = join(root, 'metrics.sqlite')
  const item = { id: 'jira:unknown', key: 'SYN-UNKNOWN', stream: 'rtt', kind: 'verification',
    eventTime: '2026-10-27T04:00:00Z', metadata: { issueId: 'unknown' } }
  const bytes = JSON.stringify({ schema: 'qa-progress-review-items/v1', sourceRef: 'unknown.json',
    observedAt: '2026-10-28T00:00:00Z', items: [item] })
  writeFileSync(join(root, 'unknown.json'), bytes)
  await admitApplicationRecords({ root, dbPath: appDbPath, coverageNormalizer, sources: [
    { id: 'calendar-unknown', type: 'item-snapshot', path: 'unknown.json', sha256: sha256(bytes) }] })
  const running = await startServer({ root, appDbPath, port: 0 })
  cleanup.push(() => new Promise(resolve => running.server.close(() => {
    rmSync(root, { recursive: true, force: true }); resolve()
  })))
  return { url: running.url, appDbPath }
}

const calendar = async url => (await fetch(`${url}/api/calendar?start=2026-10-27&end=2026-10-27`)).json()
const save = (url, body) => fetch(`${url}/api/record-identities/v1-jira%3Aunknown/corrections`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
})

it('serves a read-only record-based calendar projection and rejects invalid view dates locally', async () => {
  const { url } = await fixture()

  const response = await fetch(`${url}/api/calendar?start=2026-10-27&end=2026-10-27`)
  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject({
    mode: 'single-day', days: [{ date: '2026-10-27', rtt: { retainedCount: 0, numerator: 0 } }],
  })
  expect((await fetch(`${url}/api/calendar?start=2026-10-28&end=2026-10-27`)).status).toBe(400)
  expect((await fetch(`${url}/api/calendar`, { method: 'POST' })).status).toBe(405)
})

it('retains legacy corrections without promoting unproved site/event identity to a range total', async () => {
  const { url, appDbPath } = await fixture()
  expect((await (await fetch(`${url}/api/calendar?start=2026-10-27&end=2026-10-27`)).json())
    .days[0].rtt.components).toEqual({ passed: 0, failed: 0, blocked: 0 })

  correctRetainedRecord({ dbPath: appDbPath, recordId: 'jira:http', expectedRevision: 1,
    mutationId: 'calendar-effective-blocked', value: 'ai-verify-blocked',
    reason: 'Owner retained the blocked result for calendar review.' })

  expect((await (await fetch(`${url}/api/calendar?start=2026-10-27&end=2026-10-27`)).json())
    .days[0].rtt.components).toEqual({ passed: 0, failed: 0, blocked: 0 })
})

it('serves a reopened empty date-only envelope with an omitted optional clock', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-calendar-http-date-only-')))
  const appDbPath = join(root, 'metrics.sqlite')
  const data = { schema: 'qa-progress-review-items/v1', sourceRef: 'date-only.json',
    observedDate: '2026-10-28', items: [] }
  const bytes = JSON.stringify(data)
  writeFileSync(join(root, 'date-only.json'), bytes)
  await admitApplicationRecords({ root, dbPath: appDbPath, sources: [{ id: 'date-only',
    type: 'item-snapshot', path: 'date-only.json', sha256: sha256(bytes), observedAt: undefined }] })
  const running = await startServer({ root, appDbPath, port: 0 })
  cleanup.push(() => new Promise(resolve => running.server.close(() => {
    rmSync(root, { recursive: true, force: true }); resolve()
  })))

  const response = await fetch(`${running.url}/api/calendar?start=2026-10-28&end=2026-10-28`)
  expect(response.status).toBe(200)
  expect((await response.json()).sources[0].envelope).toMatchObject({ observedDate: '2026-10-28' })
})

it('keeps a legacy identity qualified before correction, exact replay and clear', async () => {
  const { url } = await unknownOutcomeFixture()
  expect((await calendar(url)).days[0].rtt).toMatchObject({ status: 'partial',
    reason: 'LATEST_VERIFICATION_UNPROVEN', retainedCount: 0, denominator: 0, rate: null,
    recordIds: [], unresolved: [] })

  const correction = { action: 'correct', expectedRevision: 1, mutationId: 'unknown-to-pass',
    value: 'ai-verify-pass', reason: 'Owner confirmed a recognized outcome.' }
  const saved = await save(url, correction)
  expect(saved.status).toBe(200)
  expect(await (await save(url, correction)).json()).toEqual(await saved.clone().json())
  expect((await calendar(url)).days[0].rtt).toMatchObject({ status: 'partial',
    denominator: 0, numerator: 0, rate: null, unresolved: [] })

  const cleared = await save(url, { action: 'clear', expectedRevision: 2,
    mutationId: 'clear-unknown', reason: 'Restore the retained unknown source outcome.' })
  expect(cleared.status).toBe(200)
  expect((await calendar(url)).days[0].rtt).toMatchObject({ status: 'partial',
    reason: 'LATEST_VERIFICATION_UNPROVEN', denominator: 0, rate: null })
})


it('captures one request clock per valid calendar query, independent of retained observation and event clocks', async () => {
  const { capture, fixture: candidateFixture } = await import('../rca/fixtures/candidates.mjs')
  const f = candidateFixture()
  const { descriptor } = await capture(f.root, 'http-clock')
  await admitApplicationRecords({ root: f.root, dbPath: f.appDbPath, sources: [descriptor] })
  const instants = ['2026-11-01T04:00:00Z', '2026-11-01T04:00:01Z']
  let calls = 0
  const running = await startServer({ ...f, port: 0, calendarClock: () => instants[calls++] })
  cleanup.push(() => new Promise(resolve => running.server.close(() => {
    rmSync(f.root, { recursive: true, force: true }); resolve()
  })))
  const first = await calendar(running.url), second = await calendar(running.url)
  expect(first.rca.membership.scopes[0].lastCompleteAgeMs).toBe(345600000)
  expect(second.rca.membership.scopes[0].lastCompleteAgeMs).toBe(345601000)
  expect(calls).toBe(2)
  expect(second.sources).toEqual(first.sources)
  expect(second.rca.membership.scopes[0].observedAt).toBe('2026-10-28T04:00:00Z')
  expect(second.days).toEqual(first.days)
  expect((await fetch(`${running.url}/api/calendar?start=2026-10-28&end=2026-10-27`)).status).toBe(400)
  expect(calls).toBe(2)
})
