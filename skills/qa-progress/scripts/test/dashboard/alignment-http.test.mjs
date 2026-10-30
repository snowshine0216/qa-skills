import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { rebuildIndex } from '../../lib/dashboard/index.mjs'
import { admitApplicationRecords } from '../../lib/dashboard/record-store.mjs'
import { sha256 } from '../../lib/dashboard/source.mjs'
import { startServer } from '../../lib/dashboard/server.mjs'

const disposals = []
afterEach(async () => { for (const dispose of disposals.splice(0)) await dispose() })

async function fixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'alignment-calendar-http-')))
  const data = { schema: 'qa-progress-review-items/v1', observedAt: '2026-10-27T04:00:00Z',
    sourceRef: 'fixture', coverage: { state: 'complete' }, items: [
      { id: 'jira:start', key: 'START', stream: 'rtt', kind: 'verification',
        eventTime: '2026-10-25T16:00:00Z', outcome: 'ai-verify-pass', metadata: { issueId: 'start' } },
      { id: 'jira:end', key: 'END', stream: 'rtt', kind: 'verification',
        eventTime: '2026-10-26T16:00:00Z', outcome: 'ai-verify-blocked', metadata: { issueId: 'end' } },
      { id: 'jira:untimed', key: 'UNTIMED', stream: 'rtt', kind: 'verification',
        eventTime: null, outcome: 'ai-verify-failed', metadata: { issueId: 'untimed' } },
    ] }
  const bytes = JSON.stringify(data)
  writeFileSync(join(root, 'source.json'), bytes)
  const descriptor = { id: 'fixture', type: 'item-snapshot', path: 'source.json', sha256: sha256(bytes) }
  const dbPath = join(root, 'review.sqlite'), appDbPath = join(root, 'metrics.sqlite')
  await rebuildIndex({ root, dbPath, manifest: { schema: 'qa-progress-dashboard-intake/v1', sources: [descriptor] } })
  await admitApplicationRecords({ root, dbPath: appDbPath, sources: [descriptor] })
  const running = await startServer({ root, dbPath, appDbPath, port: 0 })
  disposals.push(() => new Promise(resolve => running.server.close(() => {
    rmSync(root, { recursive: true, force: true }); resolve()
  })))
  return { ...running, root, bytes, dbPath, appDbPath, descriptor }
}

it('qualifies legacy missing-site records while preserving the legacy evidence query and immutable source route', async () => {
  const h = await fixture()
  const calendar = await (await fetch(h.url + '/api/calendar?start=2026-10-26&end=2026-10-26')).json()
  expect(calendar.days[0].rtt).toMatchObject({ retainedCount: 0, recordIds: [],
    status: 'unknown', reason: 'UNTIMED_POPULATION_MEMBER' })
  expect(calendar.untimed.map(item => item.id)).toEqual(['jira:untimed'])

  const legacy = await (await fetch(h.url + '/api/items?period=daily&date=2026-10-26')).json()
  expect(legacy.items.map(item => item.key)).toEqual(expect.arrayContaining(['START', 'UNTIMED']))
  expect(await (await fetch(h.url + '/api/evidence?id=fixture')).text()).toBe(h.bytes)
  expect((await fetch(h.url + '/api/items', { method: 'POST' })).status).toBe(405)
  expect(readFileSync(join(h.root, 'source.json'), 'utf8')).toBe(h.bytes)
})

it('keeps qualified legacy evidence available when the disposable review index is removed', async () => {
  const h = await fixture()
  rmSync(h.dbPath)
  const response = await fetch(h.url + '/api/calendar?start=2026-10-26&end=2026-10-26')
  expect(response.status).toBe(200)
  const result = await response.json()
  expect(result.days[0].rtt.recordIds).toEqual([])
  expect(result.rtt.details.map(event => event.recordId)).toContain('jira:start')
  expect(result.rtt.details.every(event => event.selection === 'identity-unproven')).toBe(true)
})
