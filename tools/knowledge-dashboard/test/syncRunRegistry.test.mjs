import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSyncRunRegistry } from '../lib/syncRunRegistry.mjs'

const dirs = []; const fresh = () => { const outputRoot = mkdtempSync(join(tmpdir(), 'sync-registry-')); dirs.push(outputRoot); return { outputRoot, syncRoot: join(outputRoot, 'sync') } }
afterEach(() => dirs.splice(0).forEach(dir => rmSync(dir, { recursive: true, force: true })))
const target = { source_id: 'source', release: '26.08' }

describe('sync run registry', () => {
  it('rejects stale scopes before reserving a run', async () => {
    const registry = await createSyncRunRegistry({ roots: fresh(), configured: [target], adapter: { discover: async () => [target], start: async () => ({}) } })
    await expect(registry.startScope({ scope: 'release', release: '26.09' })).rejects.toMatchObject({ code: 'STALE_RELEASE_SCOPE' })
    expect(await registry.list()).toEqual([])
  })
  it('retains run id and frozen target on retry only when eligible', async () => {
    let calls = 0
    const registry = await createSyncRunRegistry({ roots: fresh(), configured: [target], identity: () => 'source-26.08-20260804T000000123Z-11111111', adapter: { discover: async () => [target], start: async () => ({ status: calls++ ? 'awaiting-review' : 'failed', retry_eligible: true, counts: { writes: 0, downloads: 0 } }) } })
    const started = await registry.startScope({ scope: 'all-releases' }); await registry.waitForIdle()
    await registry.retryFailed(started.run_id); await registry.waitForIdle()
    const run = await registry.get(started.run_id)
    expect(run.attempts.map(attempt => attempt.mode)).toEqual(['start', 'retry-failed'])
    expect(run.targets).toHaveLength(1)
  })
})
