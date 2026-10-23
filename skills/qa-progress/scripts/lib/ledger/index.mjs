import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { appendAccepted } from './append.mjs'

// The store reads by id only; an append-only index document lists the record
// ids of one record family so read-only views can enumerate them.
const indexRecordId = name => `qp-index-${name}`
const MAX_INDEX_ATTEMPTS = 3

export async function readIndex(store, name) {
  return (await store.read(indexRecordId(name)))?.snapshot.entries ?? []
}

export async function addToIndex(store, name, ids, envelope) {
  for (let attempt = 1; attempt <= MAX_INDEX_ATTEMPTS; attempt += 1) {
    const current = await store.read(indexRecordId(name))
    const previous = current?.snapshot.entries ?? []
    const entries = [...new Set([...previous, ...ids])].sort()
    if (entries.length === previous.length) return
    try {
      await appendAccepted(store, { id: indexRecordId(name), kind: 'qa-progress-index', sourceKey: `index:${name}:${digestValue(entries)}`,
        payload: { schema: 'qa-progress/v1', type: 'index', name, entries }, expectedRevision: current?.revisionId ?? null }, envelope)
      return
    } catch (error) {
      // Only the derived index union is retried; contention never rewrites an answer.
      if (error.message !== 'STALE_REVISION' || attempt === MAX_INDEX_ATTEMPTS) throw error
    }
  }
}

export async function readIndexed(store, name) {
  let records = []
  for (const id of await readIndex(store, name)) records = [...records, await store.read(id)]
  return records
}
