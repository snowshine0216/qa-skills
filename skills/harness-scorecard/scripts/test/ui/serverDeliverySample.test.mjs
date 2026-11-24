// "Check a sample" through the server (SPEC-feature-delivery §5.3, T7): POST /api/delivery/sample behind
// the refresh/answer guard draws up to 5 features with an attribution (seeded, the seed stored) and
// appends one line to delivery-samples.jsonl; loadLedger turns it into delivery-sample rows, so the
// cards appear in Needs your input, an answer is a correction, and attribution.checked moves on
// /api/delivery. Real temp data root over the attribution fixture; the seed is injected; no Jira, no GitHub.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { request as httpRequest } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { openStore } from '../../lib/ledger/store.mjs'
import { startServer } from '../../lib/ui/server.mjs'
import { ATTRIBUTION_ROWS } from '../metrics/delivery/attributionFixtures.mjs'
import { receipt } from '../metrics/delivery/deliveryFixtures.mjs'

const WRITE = { 'x-scorecard': '1', 'content-type': 'application/json' }
const linesOf = (paths) => {
  const file = join(paths.dir, 'delivery-samples.jsonl')
  return existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []
}

// fetch drops a Host header, so the LAN viewer goes through node:http.
const lanPost = (port, body) => new Promise((resolve, reject) => {
  const req = httpRequest({ host: '127.0.0.1', port, path: '/api/delivery/sample', method: 'POST', headers: { ...WRITE, host: `scorecard.lan:${port}` } }, (res) => {
    const chunks = []
    res.on('data', (c) => chunks.push(c))
    res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }))
  })
  req.on('error', reject)
  req.end(body)
})

const serve = async (rows, options = {}) => {
  const root = mkdtempSync(join(tmpdir(), 'fd-sample-'))
  const paths = dataPaths(root)
  const store = openStore(paths.store)
  store.appendRows(rows, '2026-11-24T08:00:00Z', { receipts: [receipt('26.12')] })
  store.close()
  const server = await startServer({ paths, port: 0, asOf: () => '2026-11-24', newSeed: () => 7, ...options })
  return { root, paths, server, base: `http://127.0.0.1:${server.port}` }
}

describe('POST /api/delivery/sample (loopback)', () => {
  let ctx
  const post = async (body, headers = WRITE) => {
    const res = await fetch(`${ctx.base}/api/delivery/sample`, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) })
    return { status: res.status, body: await res.json() }
  }
  const get = async (path) => (await fetch(`${ctx.base}${path}`)).json()
  const checked = async () => (await get('/api/delivery?release=26.12')).metrics.find((m) => m.metricId === 'attribution.checked')
  const cards = async () => (await get('/api/queue')).items.filter((i) => i.kind === 'attribution-check')
  const answerCard = async (item, answer) => (await fetch(`${ctx.base}/api/corrections`, { method: 'POST', headers: WRITE, body: JSON.stringify({ itemId: item.id, answer, reason: 'read the PR' }) })).status

  beforeEach(async () => { ctx = await serve(ATTRIBUTION_ROWS) })
  afterEach(async () => { await ctx.server.close(); rmSync(ctx.root, { recursive: true, force: true }) })

  it('draws the sample, stores one line with the seed and answers it; the cards and the tile follow', async () => {
    const res = await post({ release: '26.12' })
    expect(res.status).toBe(200)
    expect(res.body.sample).toMatchObject({ release: '26.12', seed: 7, features: ['BCIN-6000', 'BCIN-6001'] })
    expect(res.body.sample.attributions).toHaveLength(5)
    expect(linesOf(ctx.paths)).toEqual([res.body.sample])
    expect((await cards()).map((i) => i.question)).toEqual(['Did BCIN-6000 cause BCIN-6160?', 'Did BCIN-6000 cause BCIN-9003?', 'Did BCIN-6000 cause BCIN-9005?', 'Did BCIN-6000 cause BCVE-10283?', 'Did BCIN-6001 cause BCIN-9004?'])
    expect(await checked()).toMatchObject({ pending: 5, latestSample: { at: res.body.sample.at, answered: 0, total: 5 } })
  })

  // The fixture has 2 features with an attribution, so every draw takes both: a same-seed check here would
  // pass whatever the seed did. Seed determinism is test/delivery/sampleDraw.test.mjs ("the same seed gives
  // the same sample", over 8 features); the first test checks the injected seed (7) is stored.
  it('409 while the latest sample has an unanswered card; once all are answered a new sample is drawn', async () => {
    await post({ release: '26.12' })
    expect(await post({ release: '26.12' })).toMatchObject({ status: 409, body: { error: 'UNANSWERED_SAMPLE', release: '26.12' } })
    expect(linesOf(ctx.paths)).toHaveLength(1)
    const answers = ['right', 'wrong', 'right', 'cant-tell', 'right']
    for (const [i, item] of (await cards()).entries()) expect(await answerCard(item, answers[i])).toBe(200)
    expect(await checked()).toMatchObject({ state: 'ok', k: 3, n: 4, pending: 0, byMethod: { causation: { k: 1, n: 2 }, jira: { k: 2, n: 2 } }, latestSample: { answered: 5, total: 5 } })
    expect(await cards()).toEqual([])
    const again = await post({ release: '26.12' })
    expect(again.status).toBe(200)
    expect(linesOf(ctx.paths)).toHaveLength(2)
    expect(await cards()).toHaveLength(5)
  })

  it('400 for a bad release or body, 404 for an untracked one; nothing is stored', async () => {
    expect(await post({ release: '26.x' })).toEqual({ status: 400, body: { error: 'BAD_RELEASE' } })
    expect(await post('not json')).toEqual({ status: 400, body: { error: 'INVALID_JSON' } })
    expect(await post({ release: '27.1' })).toEqual({ status: 404, body: { error: 'UNTRACKED_RELEASE', release: '27.1' } })
    expect(linesOf(ctx.paths)).toEqual([])
  })

  it('the write guard: no page header is 403, and GET is 405; nothing is stored', async () => {
    expect((await post({ release: '26.12' }, { 'content-type': 'application/json' })).status).toBe(403)
    expect((await fetch(`${ctx.base}/api/delivery/sample`)).status).toBe(405)
    expect(linesOf(ctx.paths)).toEqual([])
  })
})

describe('POST /api/delivery/sample: edge cases', () => {
  let ctx
  afterEach(async () => { await ctx.server.close(); rmSync(ctx.root, { recursive: true, force: true }) })

  it('a LAN viewer of --public is refused (403 READ_ONLY)', async () => {
    ctx = await serve(ATTRIBUTION_ROWS, { public: true })
    const res = await lanPost(ctx.server.port, JSON.stringify({ release: '26.12' }))
    expect(res).toEqual({ status: 403, body: { error: 'READ_ONLY' } })
    expect(linesOf(ctx.paths)).toEqual([])
  })

  it('a release with no attribution is 422 NO_ATTRIBUTIONS; nothing is stored', async () => {
    ctx = await serve(ATTRIBUTION_ROWS.filter((r) => r.lane === 'delivery-feature'))
    const res = await fetch(`${ctx.base}/api/delivery/sample`, { method: 'POST', headers: WRITE, body: JSON.stringify({ release: '26.12' }) })
    expect([res.status, await res.json()]).toEqual([422, { error: 'NO_ATTRIBUTIONS', release: '26.12' }])
    expect(linesOf(ctx.paths)).toEqual([])
  })
})
