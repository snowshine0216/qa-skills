import { it, expect } from 'vitest'
import { mkdtempSync, realpathSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { rebuildIndex } from '../../lib/dashboard/index.mjs'
import { queryIndex } from '../../lib/dashboard/query.mjs'
import { sha256 } from '../../lib/dashboard/source.mjs'
const item = { id: 'good', key: 'SYN-1', stream: 'rtt', kind: 'membership', eventTime: null }
it('isolates typed malformed sources before SQL while publishing valid sources and preserving source hashes', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'review-typed-')))
  const source = (id, row) => {
    const bytes = JSON.stringify({ schema: 'qa-progress-review-items/v1', observedAt: '2026-10-26T00:00:00Z', sourceRef: 'fixture', items: [row] })
    writeFileSync(join(root, `${id}.json`), bytes)
    return { id, type: 'item-snapshot', path: `${id}.json`, sha256: sha256(bytes) }
  }
  try {
    const config = { root, dbPath: join(root, 'review.sqlite') }, first = source('first', item)
    await rebuildIndex({ ...config, manifest: { schema: 'qa-progress-dashboard-intake/v1', sources: [first] } })
    const good = source('second', { ...item, id: 'new', key: 'SYN-2' })
    const malformed = [['stream', { name: 'rtt' }], ['id', {}], ['kind', []], ['key', 123], ['stream', 'foreign'], ['key', ' '], ['id', 0]]
      .map(([field, value], index) => source(`malformed-${index}`, { ...item, [field]: value }))
    const sources = [first, good, ...malformed]
    const result = await rebuildIndex({ ...config, manifest: { schema: 'qa-progress-dashboard-intake/v1', sources } })
    expect(result.accepted).toBe(2)
    expect(result.rejected).toHaveLength(malformed.length)
    expect(result.rejected.every(row => row.code === 'INVALID_ITEM')).toBe(true)
    expect(queryIndex(config).items.map(row => row.key)).toEqual(['SYN-1', 'SYN-2'])
    expect(sources.every(entry => sha256(readFileSync(join(root, entry.path))) === entry.sha256)).toBe(true)
  } finally { rmSync(root, { recursive: true, force: true }) }
})
