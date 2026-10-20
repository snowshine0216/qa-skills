import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { createEvidenceStore } from '../../../../../lib/q4-workflow/evidence/store.mjs'
import { appendAccepted } from '../../lib/ledger/append.mjs'
import { addToIndex } from '../../lib/ledger/index.mjs'
import { BATCH_INDEX, batchRecordId, compareBatchIds, readBatches } from '../../lib/confirm/records.mjs'

// T13-02 review N2: batch ids order by UTC+8 date, then by seq as a number (seq 10 comes after seq 9).
const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

test('T13-02 compareBatchIds orders by date, then seq as a number', () => {
  expect(['2026-10-21-10', '2026-10-22-1', '2026-10-21-9', '2026-10-20-11', '2026-10-21-2'].sort(compareBatchIds))
    .toEqual(['2026-10-20-11', '2026-10-21-2', '2026-10-21-9', '2026-10-21-10', '2026-10-22-1'])
})

test('T13-02 readBatches returns batches in batch order, not index (string) order', async () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'qa-progress-records-')); roots.push(root)
  const store = createEvidenceStore({ fixtureRoot: join(root, 'store'), env: process.env, collection: 'progress' })
  const envelope = { actor: 'qa-progress-reporter', recordedAt: '2026-10-21T07:00:00+08:00' }
  const ids = ['2026-10-21-9', '2026-10-21-10', '2026-10-21-2']
  for (const batchId of ids) {
    await appendAccepted(store, { id: batchRecordId(batchId), kind: 'qa-progress-confirm-batch', sourceKey: `confirm-batch:${batchId}`,
      payload: { schema: 'qa-progress/v1', type: 'confirm-batch', batchId, items: [] } }, envelope)
  }
  await addToIndex(store, BATCH_INDEX, ids.map(batchRecordId), envelope)
  expect((await readBatches(store)).map(batch => batch.batchId)).toEqual(['2026-10-21-2', '2026-10-21-9', '2026-10-21-10'])
})
