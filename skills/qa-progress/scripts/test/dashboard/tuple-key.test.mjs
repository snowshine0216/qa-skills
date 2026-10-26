import { test, expect } from 'vitest'
import { mkdtempSync, realpathSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { rebuildIndex } from '../../lib/dashboard/index.mjs'
import { queryIndex } from '../../lib/dashboard/query.mjs'
import { sha256 } from '../../lib/dashboard/source.mjs'

test('public rebuild admits distinct source/item tuples containing delimiter characters and replays stably', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'review-tuple-key-')))
  const source = (id, itemId, index) => {
    const bytes = JSON.stringify({ schema: 'qa-progress-review-items/v1', observedAt: '2026-10-26T00:00:00Z',
      sourceRef: 'sanitized fixture', items: [{ id: itemId, stream: 'rtt', kind: 'membership', key: `SYN-${index}`, eventTime: null }] })
    const path = `source-${index}.json`
    writeFileSync(join(root, path), bytes)
    return { id, type: 'item-snapshot', path, sha256: sha256(bytes) }
  }
  try {
    const sources = [source('a', 'b:c', 1), source('a:b', 'c', 2)]
    const options = { root, dbPath: join(root, 'index.sqlite'), manifest: { schema: 'qa-progress-dashboard-intake/v1', sources } }
    const first = await rebuildIndex(options)
    expect(first).toMatchObject({ accepted: 2, items: 2, rejected: [] })
    const before = queryIndex(options)
    expect(before.items.map(item => item.key).sort()).toEqual(['SYN-1', 'SYN-2'])
    expect(before.sources.map(item => [item.id, item.sha256])).toEqual(sources.map(item => [item.id, item.sha256]))
    expect(await rebuildIndex(options)).toEqual(first)
    expect(queryIndex(options)).toEqual(before)
    for (const reference of sources) expect(sha256(readFileSync(join(root, reference.path)))).toBe(reference.sha256)
  } finally { rmSync(root, { recursive: true, force: true }) }
})
