import { afterEach, expect, it } from 'vitest'
import { rmSync } from 'node:fs'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { fixture } from './fixtures/candidates.mjs'
import { post, settled } from '../sync/fixtures/local.mjs'
const cleanup = []
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close() })

it('M3: an RCA candidate read keeps a per-request timing log with the failed page status in its receipt', async () => {
  const f = fixture(); cleanup.push(() => rmSync(f.root, { recursive: true, force: true }))
  const rca = { mode: 'live', site: 'https://synthetic.atlassian.net', request: async (_config, _method, _path, body) => {
    if (body.nextPageToken) throw Object.assign(new Error('denied'), { status: 403 })
    return { issues: [{ id: '1', key: 'SYN-1', fields: { summary: 'Synthetic candidate', resolutiondate: '2026-10-26T04:00:00Z' } }], nextPageToken: 'second' }
  } }
  const running = await startServer({ ...f, port: 0, sync: { rtt: null, github: null, rca, clock: () => '2026-10-28T04:00:00Z' } })
  cleanup.push(() => new Promise(resolve => running.server.close(resolve)))
  await post(running.url, '/api/sync-attempts', { mutationId: 'timed', syncStart: '2026-10-25', syncEnd: '2026-10-27', sourceIds: ['jira-rca-candidates'] })
  const [attempt] = await settled(running.url)
  const receipt = attempt.sources[0].receipt
  expect(receipt.requestLog.map(({ index, method, ok, status }) => ({ index, method, ok, status }))).toEqual([
    { index: 0, method: 'POST', ok: true, status: null }, { index: 1, method: 'POST', ok: false, status: 403 }])
  expect(receipt.requestLog.every(entry => Number.isInteger(entry.durationMs) && entry.durationMs >= 0)).toBe(true)
  expect(receipt.requestSummary).toMatchObject({ count: 2, failed: 1 })
})
