import { join } from 'node:path'
import { expect, test } from 'vitest'
import { createEvidenceStore } from '../../../../../lib/q4-workflow/evidence/store.mjs'
import { saveAiLabelIssues } from '../../lib/ai-labels/sources.mjs'
import { confirmBatch } from '../../lib/confirm/batch.mjs'
import { space } from '../daily/fixtures/space.mjs'
import { interleavedBatchStores } from './fixtures/batch-interleaving.mjs'
const EARLY = '2026-10-25T18:00:00+08:00', LATE = '2026-10-25T19:00:00+08:00'
const FIRST = '2026-10-25-1', ID = `qp-batch-${FIRST}`
const windowOf = now => ({ start: new Date(Date.parse(now) - 86400000).toISOString(), end: now })
const input = now => ({ now, actor: 'fixture' })
const itemsOf = batch => batch.items.map(item => [item.itemNo, item.issueKey])
async function seed(root) {
  const store = createEvidenceStore({ fixtureRoot: join(root, 'store') })
  await saveAiLabelIssues({ store, envelope: { actor: 'fixture', recordedAt: EARLY }, now: EARLY,
    sources: [{ definition: { kind: 'ai-label', sourceId: 'ai-label-candidates' }, read: { status: 'partial', observed:
      ['2026-10-24T18:30:00+08:00', '2026-10-25T17:00:00+08:00'].map((createdAt, i) => ({
        key: `SYN-${i + 1}`, signal: 'miss-scan', project: 'SYN', issuetype: 'Defect', createdAt,
        aiLabels: [], reporterIsOwner: true, q4Tracked: true,
      })) } }] })
  return store
}
const cases = [
  ['distinct daily windows', EARLY, LATE, true], ['identical daily windows', EARLY, EARLY, false],
  ['general calls', null, null, false], ['general then daily', null, LATE, true], ['daily then general', LATE, null, true],
]
test.each(cases)('concurrent %s preserve immutable batches, numbering and first-asked identity', async (_, left, right, distinct) => {
  const s = space()
  try {
    const store = await seed(s.root), [firstStore, secondStore] = interleavedBatchStores(store, ID)
    const [first, second] = await Promise.all([
      confirmBatch(input(left ?? EARLY), { store: firstStore, window: left ? windowOf(left) : undefined }),
      confirmBatch(input(right ?? LATE), { store: secondStore, window: right ? windowOf(right) : undefined }),
    ])
    expect(first.batchId).toBe(FIRST)
    expect(second.batchId).toBe(distinct ? '2026-10-25-2' : FIRST)
    expect(second.written).toBe(distinct)
    expect(itemsOf(first)).toEqual(left === LATE ? [['D1', 'SYN-2']] : [['D1', 'SYN-2'], ['D2', 'SYN-1']])
    expect(itemsOf(second)).toEqual(right === LATE ? [['D1', 'SYN-2']] : [['D1', 'SYN-2'], ['D2', 'SYN-1']])
    expect(second.items[0].firstAskedIn).toBe(FIRST)
    const original = await store.read(ID)
    expect(original.history).toHaveLength(1)
    expect(original.snapshot.items).toEqual(first.items)
    const rerun = await confirmBatch(input(right ?? LATE), { store, window: right ? windowOf(right) : undefined })
    expect(rerun).toMatchObject({ batchId: second.batchId, written: false, items: second.items })
    expect((await store.read('qp-index-confirm-batches')).snapshot.entries).toHaveLength(distinct ? 2 : 1)
  } finally { s.cleanup() }
})

test('record-before-index crash recovery preserves original daily IDs and allocates the next window safely', async () => {
  const s = space()
  try {
    const store = await seed(s.root)
    const failing = { ...store, append: async request => {
      if (request.id === 'qp-index-confirm-batches') throw new Error('INJECTED_INDEX_CRASH')
      return store.append(request)
    } }
    await expect(confirmBatch(input(EARLY), { store: failing, window: windowOf(EARLY) })).rejects.toThrow('INJECTED_INDEX_CRASH')
    const original = await store.read(ID)
    expect(itemsOf(original.snapshot)).toEqual([['D1', 'SYN-2'], ['D2', 'SYN-1']])
    expect(await store.read('qp-index-confirm-batches')).toBeNull()
    expect(await confirmBatch(input(EARLY), { store, window: windowOf(EARLY) })).toMatchObject({ batchId: FIRST, written: false })
    const later = await confirmBatch(input(LATE), { store, window: windowOf(LATE) })
    expect(later).toMatchObject({ batchId: '2026-10-25-2', carriedOver: ['D1'] })
    expect(itemsOf(later)).toEqual([['D1', 'SYN-2']])
    expect(await store.read(ID)).toEqual(original)
  } finally { s.cleanup() }
})
