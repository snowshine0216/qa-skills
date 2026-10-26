import { it, expect } from 'vitest'
import { mkdtempSync, realpathSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { appendIntake } from '../../lib/dashboard/registry.mjs'
import { queryIndex } from '../../lib/dashboard/query.mjs'
import { sha256 } from '../../lib/dashboard/source.mjs'
it('append keeps earlier sources, recovers after index failure and refuses source identity reuse', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'review-registry-')))
  const source = id => {
    const bytes = JSON.stringify({ schema: 'qa-progress-review-items/v1', sourceRef: id, observedAt: '2026-10-26T00:00:00Z', items: [] })
    writeFileSync(join(root, `${id}.json`), bytes)
    return { id, type: 'item-snapshot', path: `${id}.json`, sha256: sha256(bytes) }
  }
  try {
    const first = source('first'), second = source('second')
    const initial = await appendIntake({ root, sources: [first] })
    expect((await appendIntake({ root, sources: [{ sha256: first.sha256, path: first.path, type: first.type, id: first.id }] })).accepted).toBe(1)
    await expect(appendIntake({ root, sources: [second], fault: () => { throw new Error('INTERRUPTED') } })).rejects.toThrow('INTERRUPTED')
    expect(queryIndex(initial).sources).toHaveLength(1)
    const replay = await appendIntake({ root, sources: [second] })
    expect(queryIndex(replay).sources).toHaveLength(2)
    expect(JSON.parse(readFileSync(replay.registryPath)).sources).toHaveLength(2)
    await expect(appendIntake({ root, sources: [{ ...first, sha256: 'a'.repeat(64) }] })).rejects.toThrow('SOURCE_ID_CONFLICT')
  } finally { rmSync(root, { recursive: true, force: true }) }
})
