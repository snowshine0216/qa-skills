import { afterEach, expect, it } from 'vitest'
import { rmSync } from 'node:fs'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { fixture, eventId } from '../rtt/fixtures/provider.mjs'
import { startRequest, post, settled } from '../sync/fixtures/local.mjs'
const cleanup = []
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close() })

async function synced() {
  const f = fixture(); cleanup.push(() => rmSync(f.root, { recursive: true, force: true }))
  const running = await startServer({ ...f, port: 0, sync: { rtt: f.rtt } })
  cleanup.push(() => new Promise(resolve => running.server.close(resolve)))
  await post(running.url, '/api/sync-attempts', startRequest())
  const [attempt] = await settled(running.url)
  return { url: running.url, source: attempt.sources[0].receipt.source }
}
const traceUrl = (url, params) => `${url}/api/record-trace?${new URLSearchParams(params)}`

it('M3: GET /api/record-trace reads one RTT event back from the verified sealed observation', async () => {
  const { url, source } = await synced()
  const response = await fetch(traceUrl(url, { eventId: eventId('e2'), sourceId: source.id }))
  expect(response.status).toBe(200)
  const trace = await response.json()
  expect(trace).toMatchObject({ found: true, eventId: eventId('e2'),
    evidence: { sourceId: source.id, path: source.path, sha256: source.sha256 },
    issue: { id: '42', key: 'OLD-1', url: 'https://strategyagile.atlassian.net/browse/OLD-1' },
    clock: { kind: 'comment', id: 'e2', created: '2026-10-27T10:00:00+0800' },
    decision: { rule: 'ai-verify' }, outcome: { value: 'pass', from: 'comment', line: 'ai-verify: pass' } })
})

it('M3: /api/record-trace refuses missing parameters, unknown sources and writes', async () => {
  const { url, source } = await synced()
  expect((await fetch(`${url}/api/record-trace?eventId=${encodeURIComponent(eventId('e2'))}`)).status).toBe(400)
  expect((await fetch(traceUrl(url, { eventId: eventId('e2'), sourceId: 'jira-rtt:missing' }))).status).toBe(404)
  expect((await fetch(traceUrl(url, { eventId: eventId('e2'), sourceId: source.id }), { method: 'POST' })).status).toBe(405)
})
