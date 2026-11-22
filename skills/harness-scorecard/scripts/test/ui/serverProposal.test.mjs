// D7 end to end through the server (SPEC-verify-areview-cost §4.3): a proposal-only automation-review fix
// asks "Why was this fix only a proposal?"; the answer is saved in corrections.jsonl and shows on the
// Automation fix episode and beside the "proposal only" count. A LAN viewer of --public cannot answer.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { request as httpRequest } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { openStore } from '../../lib/ledger/store.mjs'
import { startServer } from '../../lib/ui/server.mjs'

const ROW_ID = 'fix:areview:TC1_01:2026-11-21'
const ITEM = `fix-proposal:${ROW_ID}`
const fixRow = {
  id: ROW_ID, lane: 'fix', date: '2026-11-21', project: null, view: null, job: 'JOB', model: null,
  facts: { origin: 'areview', tc: 'TC1_01', step: 'plan', outcome: 'open', pr: null, prs: [], disposition: 'proposal-only', proposals: [] },
  source: { kind: 'areview-fix', ref: 'automation-review/afternoon/2026-11-21_0100/handoff/fix/tc1-01', hash: 'sha256:x', readAt: '2026-11-22T00:00:00Z' },
}
const receipt = (sourceId) => ({ sourceId, status: 'ok', startedAt: '2026-11-22T00:00:00Z', finishedAt: '2026-11-22T00:00:01Z', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null })

const call = (port, { path, method = 'GET', headers = {}, body }) => new Promise((resolve, reject) => {
  const req = httpRequest({ host: '127.0.0.1', port, path, method, headers }, (res) => {
    const chunks = []
    res.on('data', (c) => chunks.push(c))
    res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }))
  })
  req.on('error', reject)
  req.end(body)
})

describe('the proposal-only card through the server (D7)', () => {
  let main, paths, server
  const local = () => ({ host: `127.0.0.1:${server.port}`, 'x-scorecard': '1', 'content-type': 'application/json' })
  const answer = (headers) => call(server.port, { path: '/api/corrections', method: 'POST', headers, body: JSON.stringify({ itemId: ITEM, answer: 'save-reason', reason: 'plan needed a product decision' }) })
  const automationFix = async () => (await call(server.port, { path: '/api/functions', headers: { host: `127.0.0.1:${server.port}` } })).body.functions.find((f) => f.id === 'automation-fix')

  beforeAll(async () => {
    main = mkdtempSync(join(tmpdir(), 'hs-proposal-'))
    paths = dataPaths(main)
    const store = openStore(paths.store)
    store.appendRows([fixRow], '2026-11-22T00:00:00Z', { receipts: [receipt('areview-fix'), receipt('github')] })
    store.close()
    server = await startServer({ paths, port: 0, public: true, asOf: () => '2026-11-22', collect: async () => ({ exitCode: 0 }) })
  })
  afterAll(async () => { await server.close(); rmSync(main, { recursive: true, force: true }) })

  it('lists the card under Needs your input', async () => {
    const { body } = await call(server.port, { path: '/api/queue', headers: { host: `127.0.0.1:${server.port}` } })
    expect(body.items.map((i) => i.id)).toEqual([ITEM])
  })

  it('a LAN viewer cannot answer it', async () => {
    expect(await answer({ ...local(), host: `scorecard.lan:${server.port}` })).toEqual({ status: 403, body: { error: 'READ_ONLY' } })
  })

  it('the answer is saved in corrections.jsonl, leaves the queue and shows on the episode and the count', async () => {
    expect((await answer(local())).status).toBe(200)
    const line = JSON.parse(readFileSync(paths.corrections, 'utf8').trim().split('\n').at(-1))
    expect(line).toMatchObject({ rowId: ROW_ID, field: 'facts.proposalReasonGiven', to: true, reason: 'plan needed a product decision', actor: 'owner' })
    expect((await call(server.port, { path: '/api/queue', headers: { host: `127.0.0.1:${server.port}` } })).body.items).toEqual([])
    const fn = await automationFix()
    expect(fn.fixes[0]).toMatchObject({ rowId: ROW_ID, proposalReason: 'plan needed a product decision' })
    expect(fn.counts.find((c) => c.id === 'fix-proposal-only')).toMatchObject({ value: 1, reasons: [{ tc: 'TC1_01', reason: 'plan needed a product decision' }] })
  })
})
