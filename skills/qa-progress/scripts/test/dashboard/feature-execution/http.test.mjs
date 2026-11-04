import { afterEach, expect, test } from 'vitest'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { nativeFixture, writeRun, request } from './fixtures/native.mjs'
import { post, settled } from '../sync/fixtures/local.mjs'
const cleanup = []
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close() })
test('installed HTTP catalog and first Sync retain native bytes; GET acquires nothing, corrections/clear refuse, fresh process reopens without review index', async () => {
  const f = nativeFixture(); cleanup.push(f.dispose)
  writeRun(f.plansRoot, { start: '2026-10-27 23:55', state: '**running** (TC-13)' })
  const running = await startServer({ ...f, port: 0, sync: { rtt: null, github: null, rca: null, feature: f.feature } })
  cleanup.push(() => new Promise(resolve => running.server.close(resolve)))
  expect((await (await fetch(`${running.url}/api/sync-catalog`)).json()).sources).toContainEqual({ id: 'local-feature-execution', defaultSelected: true })
  await fetch(`${running.url}/api/calendar?start=2026-10-27&end=2026-10-29`)
  expect(await settled(running.url)).toEqual([])
  expect((await post(running.url, '/api/sync-attempts', { ...request('bad'), path: '/caller/path' })).status).toBe(400)
  expect((await post(running.url, '/api/sync-attempts', request())).status).toBe(202)
  expect((await settled(running.url))[0].state).toBe('succeeded')
  const calendar = await (await fetch(`${running.url}/api/calendar?start=2026-10-27&end=2026-10-29`)).json()
  expect(calendar.feature.span.recorded.handled).toBe(12)
  const records = (await (await fetch(`${running.url}/api/records`)).json()).records
  for (const action of ['correct', 'clear']) {
    expect((await post(running.url, `/api/record-identities/v1-${encodeURIComponent(records[0].id)}/corrections`, {
      mutationId: action, expectedRevision: records[0].revision, reason: 'read-only', action, value: 'ai-verify-pass' })).status).toBe(400)
  }
  const source = calendar.sources[0]
  const raw = await fetch(`${running.url}/api/evidence?id=${encodeURIComponent(source.id)}&input=0`)
  expect(raw.status).toBe(200)
  expect(await raw.text()).toContain('Run: 2026-10-27 23:55')
  await new Promise(resolve => running.server.close(resolve)); cleanup.pop()
  writeFileSync(join(f.root, 'review.sqlite'), 'deliberately disposable, not an application database')
  const child = spawnSync(process.execPath, [fileURLToPath(new URL('./fixtures/reopen.mjs', import.meta.url)), f.appDbPath], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
  expect(child.status, child.stderr).toBe(0)
  const reopened = JSON.parse(child.stdout)
  expect(reopened.feature.span).toEqual(calendar.feature.span)
  expect(reopened.feature.sourceRead.state).toBe('succeeded')
}, 25000)
