import { it, expect } from 'vitest'
import { rmSync } from 'node:fs'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { post, settled, startRequest } from '../sync/fixtures/local.mjs'
import { fixture, eventId } from './fixtures/provider.mjs'

it('acquires server-owned read-only RTT into the shared store, evidence route and calendar', async () => {
  const f = fixture()
  const { server, url } = await startServer({ ...f, port: 0, sync: { rtt: f.rtt } })
  try {
    const catalog = await (await fetch(`${url}/api/sync-catalog`)).json()
    expect(catalog.sources.map(source => source.id)).toContain('jira-rtt-verification')
    const started = await post(url, '/api/sync-attempts', startRequest({ sourceIds: ['jira-rtt-verification'] }))
    expect(started.status).toBe(202)
    const [attempt] = await settled(url)
    expect(attempt.state).toBe('succeeded')
    expect(attempt.request.requestedSources[0].adapter).toBe('jira-rtt/v1')
    const records = await (await fetch(`${url}/api/records`)).json()
    expect(records.records).toHaveLength(1)
    expect(records.records[0]).toMatchObject({ id: eventId('e2'), rawValue: 'ai-verify-pass' })
    const calendar = await (await fetch(`${url}/api/calendar?start=2026-10-27&end=2026-10-27`)).json()
    expect(calendar.span.rtt).toMatchObject({ retainedCount: 1, components: { passed: 1, failed: 0, blocked: 0 } })
    expect(calendar.rtt.meaning).toBe('latest verification per issue in the selected range')
    expect(calendar.days[0].rtt.recordIds).toEqual([eventId('e2')])
    expect(calendar.rtt.completeTotal).toBeNull()
    const source = calendar.sources[0]
    const evidence = await fetch(`${url}/api/evidence?id=${encodeURIComponent(source.id)}`)
    expect(evidence.status).toBe(200)
    expect((await evidence.json()).observations[0].comments.entries[0].id).toBe('e2')
  } finally { await new Promise(resolve => server.close(resolve)); rmSync(f.root, { recursive: true, force: true }) }
})
