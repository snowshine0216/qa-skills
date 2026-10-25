import { expect, test } from 'vitest'
import { confirmBatch } from '../../lib/confirm/batch.mjs'
import { space, request } from './fixtures/space.mjs'
import { dailyProcess } from './fixtures/cli.mjs'
import { EARLY, LATE, FIRST, INDEX, windowOf, seed, run } from './fixtures/binding.mjs'
const crashOnAppend = (store, id) => ({ ...store, append: async input => {
  if (input.id === id) throw new Error('INJECTED_PUBLICATION_CRASH')
  return store.append(input)
} })
test('record-before-index recovery retains the daily binding after intervening general publication', async () => {
  const s = space()
  try {
    const store = await seed(s)
    await expect(run(s, crashOnAppend(store, INDEX))).rejects.toThrow('INJECTED_PUBLICATION_CRASH')
    const original = await store.read(`qp-batch-${FIRST}`)
    expect(await store.read(INDEX)).toBeNull()
    const later = await confirmBatch({ now: LATE, actor: 'fixture' }, { store, window: windowOf(LATE) })
    expect(later.batchId).toBe('2026-10-25-2')
    const general = await confirmBatch({ now: LATE, actor: 'fixture' }, { store })
    expect(general.batchId).toBe('2026-10-25-3')
    const retry = dailyProcess(s, request({ now: EARLY }), { schema: 'must-not-recollect' })
    expect(retry.report.confirmation).toMatchObject({ batchId: FIRST, items: original.snapshot.items })
    expect((await store.read(INDEX)).snapshot.entries).toHaveLength(3)
    expect(await store.read(`qp-batch-${FIRST}`)).toEqual(original)
  } finally { s.cleanup() }
})
test('a prepared choice with no saved batch recovers the reserved ID without rereading candidate facts', async () => {
  const s = space()
  try {
    const store = await seed(s)
    await expect(run(s, crashOnAppend(store, `qp-batch-${FIRST}`))).rejects.toThrow('INJECTED_PUBLICATION_CRASH')
    expect(await store.read(`qp-batch-${FIRST}`)).toBeNull()
    const retry = dailyProcess(s, request({ now: EARLY }), { schema: 'must-not-recollect' })
    expect(retry.report.confirmation).toMatchObject({ batchId: FIRST })
    expect(retry.report.confirmation.items.map(item => item.issueKey)).toEqual(['SYN-2', 'SYN-1'])
    expect((await store.read(INDEX)).snapshot.entries).toEqual([`qp-batch-${FIRST}`])
  } finally { s.cleanup() }
})
test('a competing writer taking an unsaved reserved ID yields a recovery failure without allocating another ID', async () => {
  const s = space()
  try {
    const store = await seed(s)
    await expect(run(s, crashOnAppend(store, `qp-batch-${FIRST}`))).rejects.toThrow('INJECTED_PUBLICATION_CRASH')
    const competing = await confirmBatch({ now: LATE, actor: 'fixture' }, { store, window: windowOf(LATE) })
    expect(competing.items).toHaveLength(1)
    const original = await store.read(`qp-batch-${FIRST}`)
    await expect(run(s, store)).rejects.toThrow('DAILY_BATCH_RECOVERY_CONFLICT')
    expect(await store.read(`qp-batch-${FIRST}`)).toEqual(original)
    expect((await store.read(INDEX)).snapshot.entries).toEqual([`qp-batch-${FIRST}`])
    expect(await store.read('qp-batch-2026-10-25-2')).toBeNull()
  } finally { s.cleanup() }
})
