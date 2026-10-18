import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { appendAccepted } from './append.mjs'

// The store reads by id only; an append-only index document lists the record
// ids of one record family so read-only views can enumerate them.
const indexRecordId = name => `qp-index-${name}`

export async function readIndex(store, name) {
  return (await store.read(indexRecordId(name)))?.snapshot.entries ?? []
}

export async function addToIndex(store, name, ids, envelope) {
  const current = await readIndex(store, name)
  const entries = [...new Set([...current, ...ids])].sort()
  if (entries.length === current.length) return
  await appendAccepted(store, { id: indexRecordId(name), kind: 'qa-progress-index', sourceKey: `index:${name}:${digestValue(entries)}`,
    payload: { schema: 'qa-progress/v1', type: 'index', name, entries } }, envelope)
}

export async function readIndexed(store, name) {
  let records = []
  for (const id of await readIndex(store, name)) records = [...records, await store.read(id)]
  return records
}
