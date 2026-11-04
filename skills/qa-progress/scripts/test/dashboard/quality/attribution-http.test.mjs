import { readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { afterEach, expect, test } from 'vitest'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { sha256 } from '../../../lib/dashboard/source.mjs'
import { attributionNative, raw, cutoff, observedAt } from './fixtures/attribution.mjs'
const cleanup = []
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close() })
const close = running => new Promise(resolve => running.server.close(resolve))
async function sync(url, mutationId) {
  const posted = await fetch(url + '/api/sync-attempts', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ mutationId, syncStart: '2026-10-27', syncEnd: '2026-10-27', sourceIds: ['jira-issue-attribution'] }) })
  expect(posted.status).toBe(202)
  for (let i = 0; i < 100; i += 1) {
    const { attempts } = await (await fetch(url + '/api/sync-attempts')).json()
    const result = attempts.find(attempt => attempt.request.mutationId === mutationId)
    if (result && !['queued', 'running'].includes(result.state)) return result
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  throw new Error('R7_SYNC_TIMEOUT')
}
async function hashes(url, calendar) {
  const results = []
  for (const source of calendar.sources) {
    const body = Buffer.from(await (await fetch(`${url}/api/evidence?id=${encodeURIComponent(source.id)}`)).arrayBuffer())
    expect(sha256(body)).toBe(source.sha256)
    for (const [i, input] of source.envelope.inputs.entries()) {
      const bytes = Buffer.from(await (await fetch(`${url}/api/evidence?id=${encodeURIComponent(source.id)}&input=${i}`)).arrayBuffer())
      expect(sha256(bytes)).toBe(input.sha256)
      results.push({ source: source.id, index: i, sha256: sha256(bytes) })
    }
  }
  return results
}
function ownedEnvironment(root) {
  for (const [key, value] of Object.entries({ QA_SKILLS_HOME: join(root, 'qa-home'), QA_SKILLS_MAIN_ROOT: root })) {
    const previous = process.env[key]
    process.env[key] = value
    cleanup.push(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous })
  }
}
function reopened(options) {
  const serverModule = new URL('../../../lib/dashboard/server.mjs', import.meta.url).href
  const code = `import {startServer} from ${JSON.stringify(serverModule)};
    const o=${JSON.stringify(options)};const running=await startServer({...o,port:0,
      sync:{rtt:null,github:null,rca:null,feature:null,attribution:null},calendarClock:()=>${JSON.stringify(cutoff)}});
    const calendar=await(await fetch(running.url+'/api/calendar?start=2026-10-27&end=2026-10-27')).json();
    const records=await(await fetch(running.url+'/api/records')).json();
    console.log(JSON.stringify({calendar,records}));await new Promise(r=>running.server.close(r));`
  return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', code], {
    encoding: 'utf8', timeout: NODE_TIMEOUT_MS, env: { PATH: process.env.PATH, HOME: process.env.HOME,
      TMPDIR: process.env.TMPDIR, QA_SKILLS_HOME: join(options.root, 'qa-home'), QA_SKILLS_MAIN_ROOT: options.root },
  }))
}
test('native history through fenced HTTP Sync, SQLite, API bytes and a fresh server process retains cutoff qualifications',
  { timeout: NODE_TIMEOUT_MS + 10000 }, async () => {
    const f = await attributionNative(cleanup), options = { root: f.root, dbPath: join(f.root, 'review.sqlite'), appDbPath: join(f.root, 'app.sqlite') }
    ownedEnvironment(f.root)
    let rows = [], now = observedAt
    await f.answer('ai-close-confirmation', { issueKey: 'BCIN-999' })
    const running = await startServer({ ...options, port: 0, calendarClock: () => now,
      sync: { rtt: null, github: null, rca: null, feature: null, attribution: f.capability(() => rows), clock: () => observedAt } })
    let closed = false
    cleanup.push(async () => { if (!closed) await close(running) })
    expect((await sync(running.url, 'orphan')).state).toBe('succeeded')
    const calendar = async () => (await (await fetch(running.url + '/api/calendar?start=2026-10-27&end=2026-10-27')).json())
    expect((await calendar()).attribution.span).toMatchObject({ total: 0, status: 'unknown' })
    rows = [raw]
    expect((await sync(running.url, 'complete-list')).state).toBe('succeeded')
    await f.answer('ai-label-confirmation', { reviewer: 'stranger' }, cutoff)
    const ledger = f.bytes()
    expect((await sync(running.url, 'partial-history')).state).toBe('partial')
    const earlier = await calendar()
    expect(earlier.attribution.span.coverage).toMatchObject({ status: 'partial', gaps: [] })
    expect(earlier.attribution.sourceRead).toMatchObject({ state: 'partial', readAt: observedAt })
    now = cutoff
    const before = await calendar(), records = await (await fetch(running.url + '/api/records')).json()
    expect(before.attribution.span).toMatchObject({ total: 1, status: 'partial' })
    expect(before.attribution.span.coverage.gaps).toContainEqual(expect.objectContaining({ code: 'ATTRIBUTION_ANSWER_UNPROVEN' }))
    expect(await hashes(running.url, before)).not.toEqual([])
    await close(running); closed = true
    const after = reopened(options)
    expect(after.calendar).toEqual(before)
    expect(after.records).toEqual(records)
    expect(f.bytes()).toEqual(ledger)
    expect(f.calls).toHaveLength(6)
  })

test('native owner history with malformed D labels remains admitted and inspectable without breaking the public calendar', async () => {
  const f = await attributionNative(cleanup)
  ownedEnvironment(f.root)
  await f.answer('ai-label-confirmation', { issueKey: 'BCIN-777', labels: 'discovered' })
  const running = await startServer({ root: f.root, appDbPath: join(f.root, 'shape-app.sqlite'),
    dbPath: join(f.root, 'shape-review.sqlite'), port: 0, calendarClock: () => cutoff,
    sync: { rtt: null, github: null, rca: null, feature: null, attribution: f.capability([]), clock: () => observedAt } })
  cleanup.push(() => close(running))
  expect((await sync(running.url, 'malformed-native-D')).state).toBe('succeeded')
  const response = await fetch(running.url + '/api/calendar?start=2026-10-27&end=2026-10-27')
  expect(response.status).toBe(200)
  const calendar = await response.json()
  expect(calendar.attribution.span).toMatchObject({ total: 0, rows: [], status: 'unknown', missCheck: { eligible: 0, answered: 0 } })
  expect(calendar.attribution.span.unjoinedAnswers[0]).toMatchObject({ key: 'BCIN-777', contribution: 'unproven-positive' })
  // M2: the calendar names the omitted body. The admitted projection stays in the store, and the raw native
  // capture (with the owner's malformed D answer) stays byte-exact behind /api/evidence.
  expect(calendar.sources[0].envelope).not.toHaveProperty('attributionEvidence')
  expect(calendar.sources[0].envelope.omittedBodies).toEqual(['attributionEvidence'])
  const raw = await (await fetch(`${running.url}/api/evidence?id=${encodeURIComponent(calendar.sources[0].id)}`)).text()
  expect(raw).toMatch(/\\"issueKey\\":\\"BCIN-777\\",\\"labels\\":\\"discovered\\"/)
  const native = readCalendarEvidence({ dbPath: join(f.root, 'shape-app.sqlite') }).sources[0].envelope.attributionEvidence.confirmations
  expect(native).toHaveLength(1)
  expect(native[0].snapshot.labels).toBe('discovered')
  expect(await hashes(running.url, calendar)).not.toEqual([])
  expect(f.calls).toHaveLength(2)
})
