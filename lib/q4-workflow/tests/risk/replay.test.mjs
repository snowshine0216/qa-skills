import { it, expect } from 'vitest'
import { rmSync } from 'node:fs'
import * as operations from '../../risk/workflow.mjs'
import { setup, request, progress, source } from './fixtures.mjs'
it('replays unchanged source facts, rejects source conflicts and reconciles concurrent stale writers', async () => {
  const { root, store } = setup()
  try {
    const original = request('progress-9', progress())
    const first = await operations.recordProgress(original, { store })
    const replay = await operations.recordProgress(original, { store })
    expect(replay.receipt.replay).toBe(true)
    expect(replay.history).toHaveLength(1)
    const changed = progress({ actualAt: '2026-10-02T10:00:00+08:00' })
    const conflict = await operations.recordProgress({ ...original, facts: changed, source: source(changed) }, { store })
    expect(conflict.error).toBe('SOURCE_CONFLICT')
    const update = key => request('progress-9', changed, { sourceKey: key, source: source(changed), expectedRevision: first.revisionId })
    const results = await Promise.all([operations.recordProgress(update('writer:a'), { store }), operations.recordProgress(update('writer:b'), { store })])
    expect(results.filter(item => item.exitCode === 0)).toHaveLength(1)
    expect(results.find(item => item.exitCode !== 0).error).toBe('STALE_REVISION')
    expect((await store.read('progress-9')).history).toHaveLength(2)
    expect(original.facts.actualAt).toBe('2026-10-01T10:00:00+08:00')
  } finally { rmSync(root, { recursive: true, force: true }) }
})
