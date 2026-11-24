// The Releases panel's writes (SPEC-feature-delivery §3.1, §10 criterion 7): POST /api/delivery/releases
// and POST /api/delivery/sync behind the refresh/answer guard. Real temp data root, ephemeral loopback
// port; Jira is the in-process fake behind the invoker's run seam, and the sync is the injected collect.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { request as httpRequest } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { deliverySyncArgs } from '../../lib/cli/serveCommand.mjs'
import { collectCommand } from '../../lib/collector/collect.mjs'
import { createReleaseCheck } from '../../lib/readers/delivery/featureCheck.mjs'
import { startServer } from '../../lib/ui/server.mjs'
import { baseWorld, fakeRun, population } from '../readers/delivery/fakeJira.mjs'
import { fakeClock, fakeGh, ghWorld } from '../readers/delivery/fakeGh.mjs'

const WRITE = { 'x-scorecard': '1', 'content-type': 'application/json' }
const linesOf = (paths) => {
  const file = join(paths.dir, 'delivery-releases.jsonl')
  return existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []
}

describe('POST /api/delivery/releases and /api/delivery/sync (loopback)', () => {
  let root, paths, server, base, world, syncs, syncResult
  const post = async (path, body, headers = WRITE) => {
    const res = await fetch(`${base}${path}`, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) })
    return { status: res.status, body: await res.json() }
  }

  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), 'fd-releases-'))
    paths = dataPaths(root)
    world = baseWorld({ populations: { '26.12': population(), '27.1': population('27.1', 1000) } })
    syncs = []
    syncResult = { exitCode: 0, receipts: [{ sourceId: 'delivery@27.1', status: 'ok', itemsRead: 3 }] }
    const releaseCheck = createReleaseCheck({ run: (...args) => fakeRun(world)(...args) })
    const deliverySync = async (release) => { syncs.push(release); return syncResult }
    server = await startServer({ paths, port: 0, asOf: () => '2026-11-24', releaseCheck, deliverySync })
    base = `http://127.0.0.1:${server.port}`
  })
  afterEach(async () => { await server.close(); rmSync(root, { recursive: true, force: true }) })

  it('add of a release with features stores one line, syncs it and answers the new list with the sync result', async () => {
    const res = await post('/api/delivery/releases', { action: 'add', release: '27.1' })
    expect(res).toMatchObject({ status: 200, body: { added: '27.1', releases: ['27.1', '26.12'], sync: syncResult } })
    expect(linesOf(paths)).toEqual([{ at: expect.any(String), action: 'add', release: '27.1' }])
    expect(syncs).toEqual(['27.1'])
    const delivery = await (await fetch(`${base}/api/delivery`)).json()
    expect(delivery.releases).toEqual(['27.1', '26.12'])
  })

  it('a malformed release or action is 400 and an already tracked one 409; nothing is stored or synced', async () => {
    expect(await post('/api/delivery/releases', { action: 'add', release: '27.x' })).toEqual({ status: 400, body: { error: 'BAD_RELEASE' } })
    expect(await post('/api/delivery/releases', { action: 'rename', release: '27.1' })).toEqual({ status: 400, body: { error: 'BAD_ACTION' } })
    expect(await post('/api/delivery/releases', { action: 'add', release: '26.12' })).toEqual({ status: 409, body: { error: 'ALREADY_TRACKED' } })
    expect(await post('/api/delivery/releases', 'not json')).toEqual({ status: 400, body: { error: 'INVALID_JSON' } })
    expect(linesOf(paths)).toEqual([])
    expect(syncs).toEqual([])
  })

  it('a release Jira has no feature for is 422 NO_FEATURES; nothing is stored or synced', async () => {
    expect(await post('/api/delivery/releases', { action: 'add', release: '27.3' })).toEqual({ status: 422, body: { error: 'NO_FEATURES', release: '27.3' } })
    expect(linesOf(paths)).toEqual([])
    expect(syncs).toEqual([])
  })

  it('a Jira failure is 502 JIRA_UNREACHABLE with its code; nothing is stored or synced', async () => {
    world = { ...world, fail: { 'features:27.1': 'NETWORK' } }
    expect(await post('/api/delivery/releases', { action: 'add', release: '27.1' })).toEqual({ status: 502, body: { error: 'JIRA_UNREACHABLE', code: 'NETWORK' } })
    expect(linesOf(paths)).toEqual([])
    expect(syncs).toEqual([])
  })

  it('remove stores one line and hides the release; the last one may go; a second remove is 409', async () => {
    const res = await post('/api/delivery/releases', { action: 'remove', release: '26.12' })
    expect(res).toEqual({ status: 200, body: { removed: '26.12', releases: [] } })
    expect(linesOf(paths)).toEqual([{ at: expect.any(String), action: 'remove', release: '26.12' }])
    expect(await post('/api/delivery/releases', { action: 'remove', release: '26.12' })).toEqual({ status: 409, body: { error: 'NOT_TRACKED' } })
    expect(syncs).toEqual([])
    expect(await (await fetch(`${base}/api/delivery`)).json()).toMatchObject({ release: null, releases: [], releasePanel: [] })
  })

  it('sync runs the collect for a tracked release: 200 on success, 500 on failure, 404 untracked, 400 malformed', async () => {
    expect(await post('/api/delivery/sync', { release: '26.12' })).toEqual({ status: 200, body: syncResult })
    expect(syncs).toEqual(['26.12'])
    syncResult = { exitCode: 2, error: 'ENVIRONMENT' }
    expect((await post('/api/delivery/sync', { release: '26.12' })).status).toBe(500)
    expect(await post('/api/delivery/sync', { release: '27.1' })).toEqual({ status: 404, body: { error: 'UNTRACKED_RELEASE', release: '27.1' } })
    expect(await post('/api/delivery/sync', { release: '27"' })).toEqual({ status: 400, body: { error: 'BAD_RELEASE' } })
    expect(await post('/api/delivery/sync', '{')).toEqual({ status: 400, body: { error: 'INVALID_JSON' } })
    expect(syncs).toEqual(['26.12', '26.12'])
  })

  it('a sync while a collect runs is 409 COLLECT_RUNNING', async () => {
    syncResult = { exitCode: 1, error: 'COLLECT_RUNNING' }
    expect(await post('/api/delivery/sync', { release: '26.12' })).toEqual({ status: 409, body: syncResult })
  })

  it('both routes are POST only and need the page header; other origins are refused', async () => {
    expect((await fetch(`${base}/api/delivery/releases`)).status).toBe(405)
    expect((await fetch(`${base}/api/delivery/sync`)).status).toBe(405)
    expect(await post('/api/delivery/releases', { action: 'add', release: '27.1' }, { 'content-type': 'application/json' })).toEqual({ status: 403, body: { error: 'FORBIDDEN_DELIVERY_RELEASES' } })
    expect(await post('/api/delivery/sync', { release: '26.12' }, { 'content-type': 'application/json' })).toEqual({ status: 403, body: { error: 'FORBIDDEN_DELIVERY_SYNC' } })
    expect((await post('/api/delivery/sync', { release: '26.12' }, { ...WRITE, origin: 'http://evil.example' })).status).toBe(403)
    expect(linesOf(paths)).toEqual([])
    expect(syncs).toEqual([])
  })

  it('GET /api/delivery carries one Releases panel line per tracked release', async () => {
    const body = await (await fetch(`${base}/api/delivery`)).json()
    expect(body.releasePanel).toEqual([{ release: '26.12', releaseDate: null, state: 'never synced', lastSync: null }])
  })
})

// The real collect behind the serve wiring (deliverySyncArgs): Sync now re-reads a FROZEN release end to
// end, and a second sync while the first one's Jira read is still running is refused (the collect lock).
describe('POST /api/delivery/sync with the real collect', () => {
  const SEEDED_AT = '2026-11-24T08:00:00.000Z' // stores 26.12's rows with release date 2026-12-15
  const LATE = '2027-04-01T08:00:00.000Z' // more than 90 days after it: 26.12 is frozen

  it('re-reads frozen 26.12 (delivery@26.12 receipt); a second sync while the first runs is 409', async () => {
    const root = mkdtempSync(join(tmpdir(), 'fd-sync-lock-'))
    const paths = dataPaths(root)
    const run = fakeRun(baseWorld())
    const deliveryGh = () => { const clock = fakeClock(); return { run: fakeGh(ghWorld({ hits: [] })), now: clock.now, sleep: clock.sleep } } // nothing reaches GitHub
    const seeded = await collectCommand(paths, ['--sources', 'delivery'], { now: () => SEEDED_AT, jiraRun: run, deliveryGh: deliveryGh() })
    expect(seeded).toMatchObject({ exitCode: 0, receipts: [{ sourceId: 'delivery@26.12', status: 'ok' }] })
    let release = () => {}
    let started = () => {}
    const gate = new Promise((done) => { release = done })
    const firstJiraCall = new Promise((done) => { started = done })
    const slowRun = async (...args) => { started(); await gate; return run(...args) }
    const deliverySync = (r) => collectCommand(paths, deliverySyncArgs(r), { now: () => LATE, jiraRun: slowRun, deliveryGh: deliveryGh() })
    const server = await startServer({ paths, port: 0, asOf: () => '2027-04-01', deliverySync })
    const post = () => fetch(`http://127.0.0.1:${server.port}/api/delivery/sync`, { method: 'POST', headers: WRITE, body: JSON.stringify({ release: '26.12' }) })
    try {
      const first = post()
      // A frozen release skipped (no --refresh) never reaches Jira: then the first answer comes back instead.
      const which = await Promise.race([firstJiraCall.then(() => 'reading'), first.then(() => 'answered')])
      expect(which).toBe('reading')
      const second = await post()
      expect(second.status).toBe(409)
      expect(await second.json()).toMatchObject({ error: 'COLLECT_RUNNING' })
      release()
      const done = await first
      expect(done.status).toBe(200)
      expect(await done.json()).toMatchObject({ exitCode: 0, receipts: [{ sourceId: 'delivery@26.12', status: 'ok' }] })
    } finally {
      release()
      await server.close()
      rmSync(root, { recursive: true, force: true })
    }
  })
})

// serve --public: a LAN viewer reads the page, and every release write is refused.
describe('release writes from a LAN viewer (public server)', () => {
  let root, paths, server, syncs
  const call = ({ path, method = 'GET', headers = {}, body }) => new Promise((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port: server.port, path, method, headers }, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }))
    })
    req.on('error', reject)
    req.end(body)
  })

  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), 'fd-releases-public-'))
    paths = dataPaths(root)
    syncs = []
    server = await startServer({
      paths, port: 0, public: true, asOf: () => '2026-11-24',
      releaseCheck: async () => ({ ok: true, found: true }), deliverySync: async (r) => { syncs.push(r); return { exitCode: 0 } },
    })
  })
  afterEach(async () => { await server.close(); rmSync(root, { recursive: true, force: true }) })

  it('403 READ_ONLY for both routes through a LAN Host, nothing stored or synced', async () => {
    const headers = { host: `scorecard.lan:${server.port}`, ...WRITE }
    const add = JSON.stringify({ action: 'add', release: '27.1' })
    expect(await call({ path: '/api/delivery/releases', method: 'POST', headers, body: add })).toEqual({ status: 403, body: { error: 'READ_ONLY' } })
    expect(await call({ path: '/api/delivery/sync', method: 'POST', headers, body: JSON.stringify({ release: '26.12' }) })).toEqual({ status: 403, body: { error: 'READ_ONLY' } })
    expect(await call({ path: '/api/access', headers })).toEqual({ status: 200, body: { readOnly: true, public: true } })
    expect(linesOf(paths)).toEqual([])
    expect(syncs).toEqual([])
  })

  it('the panel lines are still readable there', async () => {
    const { status, body } = await call({ path: '/api/delivery', headers: { host: `scorecard.lan:${server.port}` } })
    expect(status).toBe(200)
    expect(body.releasePanel.map((l) => l.release)).toEqual(['26.12'])
  })
})
