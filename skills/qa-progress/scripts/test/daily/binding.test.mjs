import { expect, test } from 'vitest'
import { confirmBatch } from '../../lib/confirm/batch.mjs'
import { space, request } from './fixtures/space.mjs'
import { dailyProcess } from './fixtures/cli.mjs'
import { EARLY, LATE, FIRST, INDEX, windowOf, seed, run, failAfterIndex } from './fixtures/binding.mjs'
test('same daily run recovers its published batch after a later window publishes another batch', async () => {
  const s = space()
  try {
    const store = await seed(s)
    await expect(run(s, failAfterIndex(store))).rejects.toThrow('INJECTED_POST_PUBLICATION_READ')
    const original = await store.read(`qp-batch-${FIRST}`)
    const later = await confirmBatch({ now: LATE, actor: 'fixture' }, { store, window: windowOf(LATE) })
    expect(later.batchId).toBe('2026-10-25-2')
    const recovered = dailyProcess(s, request({ now: EARLY }), { schema: 'must-not-recollect' }).report.confirmation
    expect(recovered).toMatchObject({ batchId: FIRST, items: original.snapshot.items })
    expect(recovered.items.map(item => [item.itemNo, item.issueKey])).toEqual([['D1', 'SYN-2'], ['D2', 'SYN-1']])
    expect((await store.read(INDEX)).snapshot.entries).toHaveLength(2)
    expect(await store.read(`qp-batch-${FIRST}`)).toEqual(original)
  } finally { s.cleanup() }
})
