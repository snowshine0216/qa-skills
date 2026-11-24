// T5 end to end through the server (SPEC-feature-delivery §5.2, §6): the golden BCIN-6386 rows (frozen
// 2026-11-24, made by the real readers over the fakes) in the variant "#944 without MOSS's later PR"
// (readGoldenAsked944; in the golden rows MOSS's own productstrings#17589 settles #944 as replaced under
// rule 2, owner 2026-11-24) ask "Why was MOSS's PR closed?" for #944; the answer
// is saved in corrections.jsonl, leaves the queue, and moves moss.close-reason from asked to other on
// /api/delivery. A LAN viewer of --public cannot answer. Nothing is written to Jira or GitHub.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { request as httpRequest } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { openStore } from '../../lib/ledger/store.mjs'
import { startServer } from '../../lib/ui/server.mjs'
import { readGoldenAsked944 } from '../metrics/delivery/goldenDelivery.mjs'

const ROW_ID = 'delivery-pr:26.12:mstr-kiai/workstation-homescreen-admin#944:BCIN-10936'
const ITEM = `moss-close:${ROW_ID}`

const call = (port, { path, method = 'GET', headers = {}, body }) => new Promise((resolve, reject) => {
  const req = httpRequest({ host: '127.0.0.1', port, path, method, headers }, (res) => {
    const chunks = []
    res.on('data', (c) => chunks.push(c))
    res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }))
  })
  req.on('error', reject)
  req.end(body)
})

describe('the MOSS close-reason card through the server (T5)', () => {
  let main, paths, server, labelWrites
  const local = () => ({ host: `127.0.0.1:${server.port}`, 'x-scorecard': '1', 'content-type': 'application/json' })
  const get = (path) => call(server.port, { path, headers: { host: `127.0.0.1:${server.port}` } })
  const answer = (headers) => call(server.port, { path: '/api/corrections', method: 'POST', headers, body: JSON.stringify({ itemId: ITEM, answer: 'other', reason: 'strings are generated' }) })
  const closeReason = async () => (await get('/api/delivery?release=26.12')).body.metrics.find((m) => m.metricId === 'moss.close-reason')

  beforeAll(async () => {
    const { rows, receipts } = await readGoldenAsked944()
    main = mkdtempSync(join(tmpdir(), 'hs-moss-close-'))
    paths = dataPaths(main)
    const store = openStore(paths.store)
    store.appendRows(rows, '2026-11-24T08:00:00Z', { receipts })
    store.close()
    labelWrites = []
    server = await startServer({
      paths, port: 0, public: true, asOf: () => '2026-11-24', collect: async () => ({ exitCode: 0 }),
      writeLabel: async (key) => { labelWrites.push(key); return { ok: true } },
    })
  })
  afterAll(async () => { await server.close(); rmSync(main, { recursive: true, force: true }) })

  it('lists the one card under Needs your input, and the tile counts it as asked', async () => {
    const { body } = await get('/api/queue')
    expect(body.items.filter((i) => i.kind === 'moss-close').map((i) => i.id)).toEqual([ITEM])
    expect(await closeReason()).toMatchObject({ state: 'ok', count: 5, pending: 1 })
  })

  it('a LAN viewer cannot answer it', async () => {
    expect(await answer({ ...local(), host: `scorecard.lan:${server.port}` })).toEqual({ status: 403, body: { error: 'READ_ONLY' } })
  })

  it('the answer is saved in corrections.jsonl, leaves the queue and moves the count; no Jira label is written', async () => {
    expect(await answer(local())).toEqual({ status: 200, body: { written: 1, labels: [] } })
    const line = JSON.parse(readFileSync(paths.corrections, 'utf8').trim().split('\n').at(-1))
    expect(line).toMatchObject({ rowId: ROW_ID, field: 'facts.mossCloseReason', to: 'other', reason: 'strings are generated', actor: 'owner' })
    expect((await get('/api/queue')).body.items.filter((i) => i.kind === 'moss-close')).toEqual([])
    const r = await closeReason()
    expect(r).toMatchObject({ count: 6, pending: 0 })
    expect(Object.fromEntries(r.byCode.map((c) => [c.code, c.count]))).toEqual({ 'wrong-fix': 0, incomplete: 0, replaced: 1, 'defect-not-valid': 4, other: 1 })
    expect(labelWrites).toEqual([])
  })
})
