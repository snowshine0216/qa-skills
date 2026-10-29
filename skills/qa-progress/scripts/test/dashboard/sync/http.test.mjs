import { afterEach, expect, it } from 'vitest'
import { rmSync } from 'node:fs'
import { request as httpRequest } from 'node:http'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { localFixture, localSource, catalog, post, startRequest, settled, member } from './fixtures/local.mjs'
import { readLocalSource } from '../../../lib/dashboard/sync/local.mjs'

const cleanup = []
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close() })
const closeServer = server => new Promise(resolve => server.close(resolve))
async function setup(extra = {}) {
  const fixture = localFixture()
  cleanup.push(() => rmSync(fixture.root, { recursive: true, force: true }))
  const source = localSource(fixture)
  catalog(fixture, [source])
  const running = await startServer({ ...fixture, port: 0, ...extra })
  cleanup.push(() => closeServer(running.server))
  return { fixture, source, ...running }
}

it('captures a durable independent Sync request, reads real bytes, and replays after reopening', async () => {
  const { fixture, source, server, url } = await setup()
  const request = startRequest()
  const accepted = await post(url, '/api/sync-attempts', request)
  expect(accepted.status).toBe(202)
  expect(accepted.body).toMatchObject({ state: 'queued', request: { syncStart: '2026-10-01',
    syncEnd: '2026-10-27', window: { start: '2026-09-30T16:00:00.000Z', end: '2026-10-27T16:00:00.000Z' },
    requestedSources: [{ descriptor: source }] } })
  const [saved] = await settled(url)
  expect(saved).toMatchObject({ state: 'succeeded', sources: [{ state: 'succeeded', receipt: {
    retainedItems: 1, inRequestedRangeItems: 1, observedAt: '2026-10-28T02:00:00Z',
    source: { id: source.id, sha256: source.sha256 },
  } }] })
  await closeServer(server)
  const reopened = await startServer({ ...fixture, port: 0 })
  cleanup.push(() => closeServer(reopened.server))
  expect(await post(reopened.url, '/api/sync-attempts', request)).toEqual(accepted)
  expect((await settled(reopened.url))[0]).toEqual(saved)
  expect((await post(reopened.url, '/api/sync-attempts', { ...request, syncEnd: '2026-10-26' })).status).toBe(409)
})

it('serializes concurrent same-mutation starts and never acquires on GET or catalog/picker reads', async () => {
  let reads = 0
  const { url } = await setup({ sync: { readSource: input => { reads += 1; return readLocalSource(input) } } })
  await fetch(`${url}/api/sync-catalog`)
  await fetch(`${url}/api/sync-attempts`)
  expect(reads).toBe(0)
  const [a, b] = await Promise.all([
    post(url, '/api/sync-attempts', startRequest()), post(url, '/api/sync-attempts', startRequest()),
  ])
  expect(a).toEqual(b)
  expect(await settled(url)).toHaveLength(1)
  expect(reads).toBe(1)
})

it.each([
  { path: '../private.json' }, { adapter: 'live-jira' }, { records: [] }, { state: 'succeeded' },
  { sourceIds: ['not registered'] }, { mutationId: 'bad\u0000id' }, { mutationId: 'bad\ud800' },
  { syncStart: '2026-02-30' }, { syncEnd: '2026-09-01' },
])('rejects client authority injection or invalid identity/range before writes: %j', async changes => {
  const { url } = await setup()
  expect((await post(url, '/api/sync-attempts', startRequest(changes))).status).toBe(400)
  expect(await settled(url)).toEqual([])
})

it('rejects unexpected origin/host and oversized JSON without starting an attempt', async () => {
  const { url } = await setup()
  const body = JSON.stringify(startRequest())
  expect((await fetch(`${url}/api/sync-attempts`, { method: 'POST', headers: {
    origin: 'http://hostile.invalid',
  }, body })).status).toBe(403)
  const hostile = await new Promise((resolve, reject) => {
    const req = httpRequest(`${url}/api/sync-attempts`, { method: 'POST', headers: { host: 'hostile.invalid' } }, response => {
      response.resume()
      resolve(response.statusCode)
    })
    req.on('error', reject)
    req.end(body)
  })
  expect(hostile).toBe(403)
  expect((await post(url, '/api/sync-attempts', startRequest({ mutationId: 'x'.repeat(70_000) }))).status).toBe(400)
  expect(await settled(url)).toEqual([])
})

it('reports an empty or unreadable catalog as actionable unavailable, never successful empty acquisition', async () => {
  const { url, fixture } = await setup()
  catalog(fixture, [])
  expect(await post(url, '/api/sync-attempts', startRequest())).toMatchObject({ status: 503,
    body: { error: 'NO_LOCAL_EVIDENCE' } })
  expect(await settled(url)).toEqual([])
})

it('serves admitted original bytes through exact hash-bound navigation without the disposable index', async () => {
  const { url, source } = await setup()
  await post(url, '/api/sync-attempts', startRequest())
  await settled(url)
  const query = new URLSearchParams({ id: source.id, sourcePath: source.path, sourceSha256: source.sha256 })
  const response = await fetch(`${url}/api/evidence?${query}`)
  expect(response.status).toBe(200)
  expect((await response.json()).items).toHaveLength(1)
  query.set('sourceSha256', 'a'.repeat(64))
  expect((await fetch(`${url}/api/evidence?${query}`)).status).toBe(404)
})

it('retains zero usable members as partial with explicit rejection counts, never successful complete-empty', async () => {
  const { url, fixture } = await setup()
  catalog(fixture, [localSource(fixture, 'invalid-members', [member('1', { key: null })])])
  await post(url, '/api/sync-attempts', startRequest())
  const [attempt] = await settled(url)
  expect(attempt).toMatchObject({ state: 'partial', sources: [{ state: 'partial', receipt: {
    retainedItems: 0, rejectedItems: 1, reason: 'NO_USABLE_RECORDS', coverage: { claims: [] },
  } }] })
  expect((await (await fetch(`${url}/api/records`)).json()).records).toEqual([])
})
