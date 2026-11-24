// The server serves the Feature delivery tab (SPEC-feature-delivery §6): /api/delivery reads the tracked
// releases (committed config defaults replayed with <data dir>/delivery-releases.jsonl), and the tab's
// modules and styles are static files. Real temp data root, ephemeral loopback port.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { startServer } from '../../lib/ui/server.mjs'

describe('scorecard server: Feature delivery', () => {
  let root, server, base
  const get = async (path) => { const res = await fetch(`${base}${path}`); return { status: res.status, body: res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text() } }

  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), 'fd-server-'))
    const paths = dataPaths(root)
    mkdirSync(paths.dir, { recursive: true })
    writeFileSync(join(paths.dir, 'delivery-releases.jsonl'), `${JSON.stringify({ at: '2026-11-24T00:00:00Z', action: 'add', release: '27.1' })}\n`)
    server = await startServer({ paths, port: 0, asOf: () => '2026-11-24' })
    base = `http://127.0.0.1:${server.port}`
  })
  afterAll(async () => { await server.close(); rmSync(root, { recursive: true, force: true }) })

  it('/api/delivery defaults to the newest tracked release; nothing collected is an error, never a number', async () => {
    const { status, body } = await get('/api/delivery')
    expect(status).toBe(200)
    expect(body).toMatchObject({ release: '27.1', releases: ['27.1', '26.12'], features: [] })
    expect(body.metrics.map((m) => [m.state, m.reason])).toEqual(Array(14).fill(['error', 'SOURCE_NOT_COLLECTED:delivery@27.1']))
  })

  it('a malformed release is 400, an untracked one 404', async () => {
    expect(await get('/api/delivery?release=26.12%22')).toMatchObject({ status: 400, body: { error: 'INVALID_RELEASE' } })
    expect(await get('/api/delivery?release=25.1')).toMatchObject({ status: 404, body: { error: 'UNTRACKED_RELEASE' } })
  })

  it('serves the tab modules and styles', async () => {
    expect((await get('/js/render/deliveryTab.js')).status).toBe(200)
    expect((await get('/js/render/deliveryTable.js')).status).toBe(200)
    const html = (await get('/')).body
    expect(html).toContain('styles/delivery.css')
    expect(html).toContain('class="control-row span-controls"')
  })
})
