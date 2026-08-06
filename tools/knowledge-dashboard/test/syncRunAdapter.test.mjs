import { afterEach, describe, expect, it, vi } from 'vitest'

const runConfluenceSync = vi.fn()

vi.mock('../../../skills/strategy-knowledge/scripts/lib/confluence-sync/syncCommand.mjs', () => ({
  runConfluenceSync,
}))

const importAdapter = async () => import('../lib/syncRunAdapter.mjs')

afterEach(() => {
  runConfluenceSync.mockReset()
})

describe('sync run adapter', () => {
  it('passes exact releases through to the CLI adapter and preserves fixture compatibility', async () => {
    const { createDiscoveryAdapter } = await importAdapter()
    const discovery = createDiscoveryAdapter({
      configured: [{ source_id: 'source-a', release: '26.08.1' }],
    })
    await expect(discovery({ configured: [{ source_id: 'source-a', release: '26.08.1' }] })).resolves.toEqual([
      { source_id: 'source-a', release: '26.08.1', target_key: 'source-a/26.08.1', runDir: null },
    ])
    expect(runConfluenceSync).not.toHaveBeenCalled()
  })
})
