import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSyncRunRegistry } from '../lib/syncRunRegistry.mjs'

const roots = []; const fresh = () => { const outputRoot = mkdtempSync(join(tmpdir(), 'sync-scope-')); roots.push(outputRoot); return { outputRoot, syncRoot: join(outputRoot, 'sync') } }
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))
const configured = [{ source_id: 'source-a', release: '26.08' }, { source_id: 'source-b', release: '26.08' }, { source_id: 'source-a', release: '26.07' }]

describe('scoped sync', () => {
  it('discovers a deterministic release catalogue without a write', async () => {
    const registry = await createSyncRunRegistry({ roots: fresh(), configured, adapter: { discover: async () => [...configured].reverse(), start: vi.fn() } })
    const scan = await registry.scanAll()
    expect(scan).toMatchObject({ target_count: 3, releases: [{ release: '26.07', target_count: 1 }, { release: '26.08', target_count: 2 }] })
    expect(await registry.list()).toEqual([])
  })
  it('freezes the one-release target set and aggregates target outcomes', async () => {
    const start = vi.fn(async target => ({ status: target.source_id === 'source-a' ? 'awaiting-review' : 'failed', counts: { writes: 1, downloads: 0 } }))
    const registry = await createSyncRunRegistry({ roots: fresh(), configured, adapter: { discover: async () => configured, start }, identity: () => 'release-26.08-20260804T000000123Z-11111111' })
    const run = await registry.startScope({ scope: 'release', release: ' 26.08 ' })
    await registry.waitForIdle(); const finished = await registry.get(run.run_id)
    expect(finished).toMatchObject({ scope: 'release', selected_release: '26.08', total_targets: 2, completed_targets: 2, status: 'partial' })
    expect(start).toHaveBeenCalledTimes(2)
  })
})
