import { afterEach, describe, expect, it, vi } from 'vitest'
import { writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { initializeProgressStore, checkoutProgressShard, promoteProgressShard, mutateProgressUnit,
  installProgressFromPartition, replaceCanonicalProgressLocked } from '../../lib/progress-tracking/progressStore.mjs'
import { readProgress, writeLegacyProgress, materializeProgressSnapshot } from '../../lib/progress-tracking/progressRepository.mjs'
import { fixture, tree, json } from './planSync.fixtures.mjs'

const dirs = []
afterEach(async () => { await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))) })

describe('recovery blocks repository boundaries before any work', () => {
  it.each([0, 1, 2, 3, 4, 5, 6, 7, 8])('blocks repository boundary %s before reads/writes/staging/callbacks', async (index) => {
    const f = await fixture(); dirs.push(f.runDir)
    const shard = f.progress.shards[0]
    const checkout = await checkoutProgressShard(f.runDir, shard.id, { actor: 'planner' })
    const transform = vi.fn((text) => text.replace('<natural language instruction', 'authored replacement'))
    await writeFile(join(f.runDir, 'sync_plan_recovery.json'), json({ operation_id: 'internal-publication', status: 'publishing' }))
    const before = await tree(f.runDir)
    const operations = [
      () => initializeProgressStore(f.runDir),
      () => checkoutProgressShard(f.runDir, shard.id, { actor: 'planner' }),
      () => promoteProgressShard(f.runDir, checkout),
      () => mutateProgressUnit(f.runDir, shard.unit_ids[0], 'planner', transform),
      () => installProgressFromPartition(f.runDir, {}, {}),
      () => replaceCanonicalProgressLocked(f.runDir, { stagedDirectory: '/nonexistent', archiveDirectory: join(f.runDir, 'archive/forbidden'), validationContext: {} }),
      () => writeLegacyProgress(f.runDir, 'forbidden'),
      () => readProgress(f.runDir),
      () => materializeProgressSnapshot(f.runDir),
    ]
    await expect(operations[index]()).rejects.toMatchObject({ code: 'SYNC_RECOVERY_REQUIRED' })
    expect(await tree(f.runDir)).toEqual(before)
    expect(transform).not.toHaveBeenCalled()
  })
})
