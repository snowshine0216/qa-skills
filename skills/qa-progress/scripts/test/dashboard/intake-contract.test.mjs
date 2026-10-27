import { it, expect } from 'vitest'
import { mkdtempSync, realpathSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { rebuildIndex } from '../../lib/dashboard/index.mjs'
import { queryIndex } from '../../lib/dashboard/query.mjs'
import { startServer } from '../../lib/dashboard/server.mjs'
import { sha256 } from '../../lib/dashboard/source.mjs'
const snapshot = id => ({ schema: 'qa-progress-review-items/v1', observedAt: '2026-10-26T00:00:00Z', sourceRef: 'fixture', gaps: [],
  items: [{ id, key: id, stream: 'rtt', kind: 'membership', eventTime: null }] })
it('quarantines the exact Standards gaps-object repro and keeps valid source query/HTTP available', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'intake-contract-')))
  const sources = ['good', 'malformed'].map(id => {
    const bytes = JSON.stringify({ ...snapshot(id), gaps: id === 'malformed' ? {} : [] })
    writeFileSync(join(root, `${id}.json`), bytes)
    return { id, type: 'item-snapshot', path: `${id}.json`, sha256: sha256(bytes) }
  })
  const options = { root, dbPath: join(root, 'index.sqlite'), manifest: { schema: 'qa-progress-dashboard-intake/v1', sources } }
  let server
  try {
    const indexed = await rebuildIndex(options)
    expect(indexed).toMatchObject({ accepted: 1, items: 1, rejected: [{ id: 'malformed', code: 'INVALID_PROJECTION_SHAPE' }] })
    const query = queryIndex(options)
    expect(query.items.map(item => item.key)).toEqual(['good'])
    const started = await startServer({ ...options, port: 0 }); server = started.server
    const response = await fetch(`${started.url}/api/items`)
    expect(response.status).toBe(200)
    expect((await response.json()).rejected).toEqual(indexed.rejected)
    expect((await fetch(started.url, { method: 'HEAD' })).status).toBe(200)
    expect((await fetch(`${started.url}/api/items`, { method: 'POST' })).status).toBe(405)
    expect((await rebuildIndex(options)).digest).toBe(indexed.digest)
    for (const source of sources) expect(sha256(readFileSync(join(root, source.path)))).toBe(source.sha256)
  } finally { if (server) await new Promise(resolve => server.close(resolve)); rmSync(root, { recursive: true, force: true }) }
})
