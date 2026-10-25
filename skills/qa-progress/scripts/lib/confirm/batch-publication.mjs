import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { appendAccepted, verifiedReadback } from '../ledger/append.mjs'
import { addToIndex } from '../ledger/index.mjs'
import { BATCH_INDEX, batchRecordId, readBatches } from './records.mjs'

// Seqs are contiguous. Recover records saved before their index publication.
export async function batchesWithToday(store, today, envelope) {
  let ids = []
  while (await store.read(batchRecordId(`${today}-${ids.length + 1}`))) ids = [...ids, batchRecordId(`${today}-${ids.length + 1}`)]
  await addToIndex(store, BATCH_INDEX, ids, envelope)
  return readBatches(store)
}

// Batch IDs are immutable. A concurrent allocator may win the same next ID;
// only that collision triggers a fresh read and rebuild of the whole batch.
export async function saveBatch(store, batch, envelope) {
  const id = batchRecordId(batch.batchId)
  let receipt
  try {
    receipt = await appendAccepted(store, { id, kind: 'qa-progress-confirm-batch', expectedRevision: null,
      sourceKey: `confirm-batch:${batch.batchId}:${digestValue(batch.items)}`,
      payload: { schema: 'qa-progress/v1', type: 'confirm-batch', ...batch } }, envelope)
  } catch (error) {
    if (!['STALE_REVISION', 'SOURCE_CONFLICT'].includes(error.message)) throw error
    if ((await store.read(id))?.kind !== 'qa-progress-confirm-batch') throw error
    return false
  }
  await verifiedReadback(store, receipt)
  await addToIndex(store, BATCH_INDEX, [receipt.id], envelope)
  return !receipt.replay
}
