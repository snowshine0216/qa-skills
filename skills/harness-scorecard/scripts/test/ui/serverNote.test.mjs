// POST /api/corrections with a note (SPEC-unit-details §2.1): this machine writes one
// corrections.jsonl line with field note; a LAN viewer of `serve --public` is refused (READ_ONLY).
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { request as httpRequest } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { openStore } from '../../lib/ledger/store.mjs'
import { startServer } from '../../lib/ui/server.mjs'

const source = { kind: 'jira-search', ref: 'jira:BCIN-1', hash: 'sha256:x', readAt: '2026-11-14T00:00:00Z' }
const verify = { id: 'verify:BCIN-1', lane: 'verify', date: '2026-11-12', project: 'BCIN', view: null, job: null, model: null, source, facts: { label: 'block', eligible: false, featureKeys: [] } }

describe('a note through the answer route', () => {
  let main, paths, server
  const call = ({ host = '127.0.0.1', body }) => new Promise((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port: server.port, path: '/api/corrections', method: 'POST', headers: { host: `${host}:${server.port}`, 'x-scorecard': '1', 'content-type': 'application/json' } }, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }))
    })
    req.on('error', reject)
    req.end(JSON.stringify(body))
  })
  const lines = () => { try { return readFileSync(paths.corrections, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) } catch { return [] } }

  beforeAll(async () => {
    main = mkdtempSync(join(tmpdir(), 'hs-note-'))
    paths = dataPaths(main)
    const store = openStore(paths.store)
    store.appendRows([verify], '2026-11-14T00:00:00Z', { receipts: [] })
    store.close()
    server = await startServer({ paths, port: 0, public: true, asOf: () => '2026-11-18', writeLabel: async () => ({ ok: true }), labelAllowed: () => false })
  })
  afterAll(async () => { await server.close(); rmSync(main, { recursive: true, force: true }) })

  it('this machine saves the note as one corrections line with field note; no label is written', async () => {
    const res = await call({ body: { note: { rowId: 'verify:BCIN-1', text: 'VPN was down' } } })
    expect(res).toEqual({ status: 200, body: { written: 1, labels: [] } })
    expect(lines().slice(-1)).toEqual([expect.objectContaining({ rowId: 'verify:BCIN-1', field: 'note', note: 'VPN was down', actor: 'owner' })])
  })
  it('a LAN viewer is refused before anything is read or written', async () => {
    const before = lines().length
    const res = await call({ host: 'scorecard.lan', body: { note: { rowId: 'verify:BCIN-1', text: 'from the LAN' } } })
    expect(res).toEqual({ status: 403, body: { error: 'READ_ONLY' } })
    expect(lines()).toHaveLength(before)
  })
  it('an unknown row or an empty note is refused', async () => {
    expect((await call({ body: { note: { rowId: 'verify:NOPE-1', text: 'x' } } })).status).toBe(404)
    expect((await call({ body: { note: { rowId: 'verify:BCIN-1', text: '' } } })).body).toEqual({ error: 'NOTE_REQUIRED' })
  })
  it('the note shows on the unit in /api/rows and changes no number', async () => {
    await call({ body: { note: { rowId: 'verify:BCIN-1', text: 'VPN was down' } } })
    const body = await (await fetch(`http://127.0.0.1:${server.port}/api/rows?metric=verify.fallback`)).json()
    expect(body.hits[0]).toMatchObject({ key: 'BCIN-1', corrected: false, notes: expect.arrayContaining([expect.objectContaining({ note: 'VPN was down' })]) })
  })
})
