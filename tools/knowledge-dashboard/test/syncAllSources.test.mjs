import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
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
    expect(scan).toMatchObject({ target_count: 3, releases: [{ release: '26.07', target_count: 1, source_ids: ['source-a'] }, { release: '26.08', target_count: 2, source_ids: ['source-a', 'source-b'] }] })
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

  it('uses only the latest completed result to mark a discovered target unchanged', async () => {
    const rows = configured.slice(0, 1)
    let calls = 0
    const registry = await createSyncRunRegistry({
      roots: fresh(), configured: rows, identity: () => `sync-scan-20260804T000000123Z-${++calls}1111111`,
      adapter: { discover: async () => rows, start: async () => ({ status: 'awaiting-review' }) },
    })
    expect((await registry.scanAll()).items[0].state).toBe('changed')
    await registry.startScope({ scope: 'all-releases' }); await registry.waitForIdle()
    expect((await registry.scanAll()).items[0].state).toBe('unchanged')
  })

  it('marks a target changed when its newer completed result is partial after an older success', async () => {
    const rows = configured.slice(0, 1)
    const ids = [
      'sync-scan-20260804T000000123Z-11111111',
      'sync-scan-20260804T000000123Z-22222222',
    ]
    let calls = 0
    const registry = await createSyncRunRegistry({
      roots: fresh(), configured: rows, identity: () => ids.shift(),
      now: () => new Date('2026-08-04T00:00:00.000Z'),
      adapter: { discover: async () => rows, start: async () => ({ status: calls++ === 0 ? 'awaiting-review' : 'partial' }) },
    })
    await registry.startScope({ scope: 'all-releases' }); await registry.waitForIdle()
    await registry.startScope({ scope: 'all-releases' }); await registry.waitForIdle()

    expect((await registry.list()).map(run => [run.run_id, run.status])).toEqual([
      ['sync-scan-20260804T000000123Z-22222222', 'partial'],
      ['sync-scan-20260804T000000123Z-11111111', 'awaiting-review'],
    ])
    expect((await registry.scanAll()).items[0].state).toBe('changed')
  })

  it('retains target result evidence and monotonic phase events in the parent aggregate', async () => {
    const seen = []
    const registry = await createSyncRunRegistry({
      roots: fresh(), configured,
      adapter: {
        discover: async () => configured,
        start: async ({ source_id, update }) => {
          await update({ phase_id: 'S1', phase_name: 'Freeze scope', percent: 50, completed: 1, total: 2 })
          await update({ phase_id: 'S5', phase_name: 'Index and finalize', percent: 100, completed: 2, total: 2 })
          seen.push(source_id)
          return {
            status: 'partial', snapshot_id: `sha256:${source_id}`, counts: { writes: 1, downloads: 0 },
            items: [{ item_id: source_id, diagnosis: 'blocked child', retry_eligible: true }],
            blockers: [{ source_id }], artifacts: [{ digest: `sha256:${source_id}:artifact` }],
          }
        },
      }, identity: () => 'sync-evidence-20260804T000000123Z-11111111',
    })
    const started = await registry.startScope({ scope: 'all-releases' })
    await registry.waitForIdle()
    const finished = await registry.get(started.run_id)
    const events = readFileSync(join(registry.syncRoot, 'runs', started.run_id, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(seen).toEqual(['source-a', 'source-a', 'source-b'])
    expect(finished).toMatchObject({ status: 'partial', counts: { writes: 3, downloads: 0 } })
    expect(finished.items).toHaveLength(3)
    expect(finished.blockers).toHaveLength(3)
    expect(finished.artifacts).toHaveLength(3)
    expect(events.filter(event => event.type === 'phase-progress')).toHaveLength(6)
  })
})
