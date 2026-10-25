import { existsSync } from 'node:fs'
import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { confirmBatch } from '../confirm/batch.mjs'
import { saveBatch } from '../confirm/batch-publication.mjs'
import { BATCH_INDEX, batchRecordId } from '../confirm/records.mjs'
import { addToIndex } from '../ledger/index.mjs'
import { json, saveJson } from './package.mjs'

// The daily run lock and request hash guard own this checkpoint. Save the exact
// choice before publishing a new batch, including reused and empty choices.
export async function boundConfirmation(input, { path, store, window, candidateEvents }) {
  if (!existsSync(path)) return confirmBatch(input, { store, window, candidateEvents,
    beforePublish: choice => saveJson(path, choice) })
  const { batch, result } = json(path)
  if (!batch) return result
  const envelope = { actor: input.actor, recordedAt: input.now }
  const id = batchRecordId(batch.batchId)
  const current = await store.read(id)
  if (!current) await saveBatch(store, batch, envelope)
  const saved = current ?? await store.read(id)
  const expected = { schema: 'qa-progress/v1', type: 'confirm-batch', ...batch }
  if (!saved || digestValue(saved.snapshot) !== digestValue(expected)) throw new Error('DAILY_BATCH_RECOVERY_CONFLICT')
  await addToIndex(store, BATCH_INDEX, [id], envelope)
  return { ...result, written: false }
}
