import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { classifySyncRun } from '../lib/syncRunViewModel.mjs'

const runConfluenceSync = vi.fn()
const liveAdapters = vi.hoisted(() => new Map())
const createLiveAdapter = vi.hoisted(() => vi.fn(({ source }) => {
  const adapter = liveAdapters.get(source.id)
  if (!adapter) throw new Error(`No live adapter configured for ${source.id}`)
  return adapter
}))

vi.mock('../../../skills/strategy-knowledge/scripts/lib/confluence-sync/syncCommand.mjs', () => ({
  runConfluenceSync,
}))

vi.mock('../../../skills/strategy-knowledge/scripts/lib/confluence-sync/sourceAdapters.mjs', () => ({
  createLiveAdapter,
}))

const importAdapter = async () => import('../lib/syncRunAdapter.mjs')

afterEach(() => {
  runConfluenceSync.mockReset()
  createLiveAdapter.mockClear()
  liveAdapters.clear()
})

describe('sync run adapter', () => {
  it('passes exact releases through to the CLI adapter and preserves fixture compatibility', async () => {
    const { createDiscoveryAdapter } = await importAdapter()
    const discovery = createDiscoveryAdapter({
      configured: [{ source_id: 'source-a', release: '26.08.1' }],
    })
    await expect(discovery({ configured: [{ source_id: 'source-a', release: '26.08.1' }] })).resolves.toEqual([
      { source_id: 'source-a', release: '26.08.1', target_key: 'source-a::26.08.1', runDir: null },
    ])
    expect(runConfluenceSync).not.toHaveBeenCalled()
  })

  it('classifies legacy aggregate, legacy concrete, and schema-v4 scopes without rewriting records', () => {
    const aggregate = { scope: 'all-configured-sources', total_sources: 2, children: [{}, {}] }
    const concrete = { source_id: 'source-a', release: '26.08', run_id: 'legacy-run' }
    const current = { scope: 'release', selected_release: '26.09', total_targets: 3, targets: [{}, {}, {}] }
    expect(classifySyncRun(aggregate)).toMatchObject({ scope: 'all-releases', scope_label: 'All releases', target_count: 2, legacy: true })
    expect(classifySyncRun(concrete)).toMatchObject({ scope: 'release', selected_release: '26.08', scope_label: '26.08', target_count: 1, legacy: true })
    expect(classifySyncRun(current)).toMatchObject({ scope: 'release', selected_release: '26.09', target_count: 3, legacy: false })
    expect(aggregate).toEqual({ scope: 'all-configured-sources', total_sources: 2, children: [{}, {}] })
  })

  it('discovers every release from full configured source definitions through one lazy live adapter per root', async () => {
    const { createCliSyncAdapter } = await importAdapter()
    const sourceA = {
      id: 'source-a', kind: 'confluence', root_page_id: 'root-a',
      release_folder_pattern: '^\\d{2}\\.\\d{2}$', pilot_release: '26.08',
    }
    const sourceB = {
      id: 'source-b', kind: 'confluence', root_page_id: 'root-b',
      release_folder_pattern: '^\\d{2}\\.\\d{2}$', pilot_release: '26.07',
    }
    const listReleaseFolders = vi.fn()
    liveAdapters.set('source-a', { listReleaseFolders: async () => ({
      folders: [{ page_id: 'a08', title: '26.08', release_key: '26.08' }, { page_id: 'a07', title: '26.07', release_key: '26.07' }],
      diagnostics: [],
    }) })
    liveAdapters.set('source-b', { listReleaseFolders: async () => {
      listReleaseFolders()
      return { folders: [{ page_id: 'b08', title: '26.08', release_key: '26.08' }], diagnostics: [] }
    } })

    const adapter = createCliSyncAdapter({ roots: { mainRoot: '/main' }, sources: [sourceB, sourceA] })
    expect(createLiveAdapter).not.toHaveBeenCalled()
    const discovered = await adapter.discover({ scope: 'all-releases' })

    expect(discovered).toEqual([
      { source_id: 'source-a', release: '26.07', target_key: 'source-a::26.07', page_id: 'a07', title: '26.07' },
      { source_id: 'source-a', release: '26.08', target_key: 'source-a::26.08', page_id: 'a08', title: '26.08' },
      { source_id: 'source-b', release: '26.08', target_key: 'source-b::26.08', page_id: 'b08', title: '26.08' },
    ])
    expect(createLiveAdapter).toHaveBeenCalledTimes(2)
    expect(createLiveAdapter.mock.calls.map(([input]) => input.source)).toEqual([sourceB, sourceA])
    expect(listReleaseFolders).toHaveBeenCalledTimes(1)
  })

  it('propagates typed discovery diagnostics and root failures', async () => {
    const { createCliSyncAdapter } = await importAdapter()
    const source = {
      id: 'source-a', root_page_id: 'root-a', release_folder_pattern: '^\\d{2}\\.\\d{2}$',
    }
    const diagnostic = { code: 'RELEASE_KEY_COLLISION', release_key: '26.08', page_ids: ['1', '2'], titles: ['26.8', '26.08'] }
    liveAdapters.set('source-a', { listReleaseFolders: async () => ({ folders: [], diagnostics: [diagnostic] }) })
    const adapter = createCliSyncAdapter({ roots: { mainRoot: '/main' }, sources: [source] })

    await expect(adapter.discover({ scope: 'all-configured-sources' })).rejects.toMatchObject({
      code: 'RELEASE_KEY_COLLISION',
      details: expect.objectContaining({ source_id: 'source-a', root_page_id: 'root-a', operation: 'listReleaseFolders' }),
      diagnostics: [diagnostic],
    })

    liveAdapters.set('source-a', { listReleaseFolders: async () => {
      const error = new Error('configured root is not accessible')
      error.code = 'CONFIGURED_ROOT_INACCESSIBLE'
      error.details = { root_page_id: 'root-a', operation: 'listChildren' }
      throw error
    } })
    const failureAdapter = createCliSyncAdapter({ roots: { mainRoot: '/main' }, sources: [source] })
    await expect(failureAdapter.discover({ scope: 'all-configured-sources' })).rejects.toMatchObject({
      code: 'CONFIGURED_ROOT_INACCESSIBLE',
      details: expect.objectContaining({ source_id: 'source-a', root_page_id: 'root-a', operation: 'listChildren' }),
    })
  })

  it('keeps explicit release execution passthrough exact and does not discover first', async () => {
    const { createCliSyncAdapter } = await importAdapter()
    const runRoot = await mkdtemp(join(tmpdir(), 'sync-adapter-'))
    runConfluenceSync.mockImplementation(async ({ reportPath }) => {
      await writeFile(reportPath, JSON.stringify({
        status: 'awaiting-review', counts: { terminally_accounted: 1, frozen_discovered: 1 },
        attachment_inventory: [], snapshot_id: 'sha256:explicit', corpus: {}, workers: {},
      }))
    })
    const adapter = createCliSyncAdapter({ roots: { mainRoot: '/main' }, sources: [] })

    try {
      await adapter.start({
        source_id: 'source-a', release: '26.08.1', run_id: 'run-1', runDir: join(runRoot, 'child'),
        operationLease: { release: vi.fn() }, update: vi.fn(), mode: 'start',
      })
      expect(runConfluenceSync).toHaveBeenCalledWith(expect.objectContaining({
        mainRoot: '/main', sourceId: 'source-a', release: '26.08.1', runId: 'run-1',
      }))
      expect(runConfluenceSync).not.toHaveBeenCalledWith(expect.objectContaining({ dryRun: true }))
    } finally {
      await rm(runRoot, { recursive: true, force: true })
    }
  })
})
