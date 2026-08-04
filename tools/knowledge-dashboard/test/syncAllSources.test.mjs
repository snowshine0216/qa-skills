import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSyncRunRegistry } from '../lib/syncRunRegistry.mjs'

const roots = []
const fresh = () => {
  const outputRoot = mkdtempSync(join(tmpdir(), 'sync-all-'))
  roots.push(outputRoot)
  return { outputRoot, syncRoot: join(outputRoot, 'sync') }
}
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

const configured = [
  { source_id: 'source-a', release: '26.08' },
  { source_id: 'source-b', release: '26.07' },
]

describe('all configured sources sync', () => {
  it('scans every frozen configured source without writing a run', async () => {
    const registry = await createSyncRunRegistry({ roots: fresh(), configured, adapter: vi.fn() })
    const scan = await registry.scanAll()
    expect(scan).toMatchObject({ scope: 'all-configured-sources', configured_count: 2, changed: 2, unchanged: 0 })
    expect(scan.items.map(item => [item.source_id, item.release, item.state])).toEqual([['source-a', '26.08', 'changed'], ['source-b', '26.07', 'changed']])
    expect(await registry.list()).toEqual([])
  })

  it('starts one parent with immutable child scope and monotonic aggregate progress', async () => {
    const seen = []
    const adapter = async ({ source_id, release, update }) => {
      seen.push([source_id, release])
      await update({ phase_id: 'S1', phase_name: 'Freeze scope', percent: 50, completed: 1, total: 2 })
      await update({ phase_id: 'S5', phase_name: 'Index and finalize', percent: 100, completed: 2, total: 2 })
      return { status: 'awaiting-review', snapshot_id: `sha256:${source_id}`, counts: { writes: source_id === 'source-a' ? 1 : 0, downloads: 0 }, items: [{ item_id: `${source_id}:article`, source_id, release, state: source_id === 'source-a' ? 'changed' : 'unchanged', retry_eligible: false, resume_eligible: false }] }
    }
    const registry = await createSyncRunRegistry({ roots: fresh(), configured, adapter, identity: () => 'sync-all-fixed' })
    const started = await registry.startAll({ scope: 'all-configured-sources' })
    expect(started).toMatchObject({ run_id: 'sync-all-fixed', scope: 'all-configured-sources', children: configured })
    await registry.waitForIdle()
    const finished = await registry.get(started.run_id)
    expect(seen).toEqual([['source-a', '26.08'], ['source-b', '26.07']])
    expect(finished).toMatchObject({ status: 'awaiting-review', percent: 100, completed_sources: 2, total_sources: 2 })
    expect(finished.items.map(item => item.state)).toEqual(['changed', 'unchanged'])
    const events = readFileSync(join(registry.syncRoot, 'runs', started.run_id, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    const progress = events.filter(event => event.type === 'phase-progress').map(event => event.percent)
    expect(progress).toEqual([...progress].sort((a, b) => a - b))
  })

  it('preserves failed sibling diagnosis and excludes completed items from retry eligibility', async () => {
    const adapter = async ({ source_id }) => source_id === 'source-a'
      ? { status: 'awaiting-review', items: [{ item_id: 'done', source_id, state: 'unchanged', retry_eligible: false }] }
      : { status: 'partial', items: [{ item_id: 'blocked', source_id, state: 'blocked', diagnosis: 'Attachment incomplete', retry_eligible: true }] }
    const registry = await createSyncRunRegistry({ roots: fresh(), configured, adapter, identity: () => 'sync-all-partial' })
    const started = await registry.startAll({ scope: 'all-configured-sources' })
    await registry.waitForIdle()
    expect(await registry.get(started.run_id)).toMatchObject({ status: 'partial', items: [expect.objectContaining({ item_id: 'done', retry_eligible: false }), expect.objectContaining({ item_id: 'blocked', diagnosis: 'Attachment incomplete', retry_eligible: true })] })
  })

  it('rejects invalid scope and duplicate active parent starts', async () => {
    let finish
    let calls = 0
    const adapter = () => calls++ === 0 ? new Promise(resolve => { finish = resolve }) : Promise.resolve({ status: 'awaiting-review', items: [] })
    const registry = await createSyncRunRegistry({ roots: fresh(), configured, adapter, identity: () => 'sync-all-active' })
    await expect(registry.startAll({ scope: 'release-26.08' })).rejects.toThrow('all-configured-sources')
    await registry.startAll({ scope: 'all-configured-sources' })
    await expect(registry.startAll({ scope: 'all-configured-sources' })).rejects.toThrow(/active sync/i)
    await vi.waitUntil(() => typeof finish === 'function')
    finish({ status: 'awaiting-review', items: [] })
    await registry.waitForIdle()
  })
})
