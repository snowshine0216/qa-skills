import { afterEach, expect, it } from 'vitest'
import { rmSync } from 'node:fs'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { fixture } from '../rca/fixtures/candidates.mjs'
import { post, settled } from '../sync/fixtures/local.mjs'
const cleanup = []
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close() })

async function partialRca() {
  const f = fixture(); cleanup.push(() => rmSync(f.root, { recursive: true, force: true }))
  const rca = { mode: 'live', site: 'https://synthetic.atlassian.net', request: async (_config, _method, _path, body) => {
    if (body.nextPageToken) throw Object.assign(new Error('denied'), { status: 403 })
    return { issues: [{ id: '1', key: 'SYN-1', fields: { summary: 'Synthetic candidate', resolutiondate: '2026-10-26T04:00:00Z' } }], nextPageToken: 'second' }
  } }
  const running = await startServer({ ...f, port: 0, sync: { rtt: null, github: null, rca, clock: () => '2026-10-28T04:00:00Z' } })
  cleanup.push(() => new Promise(resolve => running.server.close(resolve)))
  await post(running.url, '/api/sync-attempts', { mutationId: 'trace', syncStart: '2026-10-25', syncEnd: '2026-10-27', sourceIds: ['jira-rca-candidates'] })
  const [attempt] = await settled(running.url)
  return { url: running.url, attempt }
}
const traceUrl = (url, attemptId, sourceKey) =>
  `${url}/api/source-trace?attemptId=${encodeURIComponent(attemptId)}&sourceKey=${encodeURIComponent(sourceKey)}`

it('M3: GET /api/source-trace explains one source of one attempt from its receipt and verified sealed snapshot', async () => {
  const { url, attempt } = await partialRca()
  const response = await fetch(traceUrl(url, attempt.attemptId, attempt.sources[0].sourceKey))
  expect(response.status).toBe(200)
  const trace = await response.json()
  expect(trace).toMatchObject({ schema: 'qa-progress-source-trace/v1', sourceId: 'jira-rca-candidates', provider: 'jira',
    site: 'synthetic.atlassian.net', state: 'partial', evidence: 'verified',
    syncRange: { startDate: '2026-10-25', endDate: '2026-10-27' } })
  expect(trace.queries).toHaveLength(1)
  expect(trace.queries[0].query).toMatch(/resolved >= /)
  expect(trace.queries[0]).toMatchObject({ status: 'partial', terminalReached: false, pages: 1 })
  expect(trace.requests).toMatchObject({ timing: 'recorded', summary: { count: 2, failed: 1 } })
  expect(trace.requests.entries[1]).toMatchObject({ ok: false, status: 403 })
  expect(trace.why[0]).toEqual({ code: 'RCA_SELECTOR_INCOMPLETE' })
})

it('M3: /api/source-trace refuses missing parameters, unknown attempts and writes', async () => {
  const { url, attempt } = await partialRca()
  expect((await fetch(`${url}/api/source-trace`)).status).toBe(400)
  expect((await fetch(traceUrl(url, 'missing', attempt.sources[0].sourceKey))).status).toBe(404)
  expect((await fetch(traceUrl(url, attempt.attemptId, '["local","nope"]'))).status).toBe(404)
  expect((await fetch(traceUrl(url, attempt.attemptId, attempt.sources[0].sourceKey), { method: 'POST' })).status).toBe(405)
})
