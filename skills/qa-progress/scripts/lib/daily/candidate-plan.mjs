import { appendRecord } from '../../../../../lib/q4-workflow/evidence/records.mjs'
import { SCHEMA } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { saveDailyCandidates, dailyCandidateIds } from './candidates.mjs'

export const referenceOf = record => record ? { revisionId: record.revisionId, hash: record.digest } : null
const atRevision = record => record && { ...record,
  history: record.history.slice(0, record.history.findIndex(item => item.revisionId === record.revisionId) + 1) }

// Reuse the canonical writers against an isolated projection. Only references are
// persisted; the immutable collection remains the single copy of source facts.
export async function planCandidates(collection, input, store, intent) {
  const ids = dailyCandidateIds(collection)
  if (intent && JSON.stringify(ids) !== JSON.stringify(intent.entries.map(entry => entry.id))) {
    throw new Error('DAILY_CANDIDATE_CONFLICT')
  }
  const records = new Map(), steps = [], entries = []
  for (const id of ids) {
    const expected = intent?.entries.find(entry => entry.id === id)
    const record = expected ? expected.before ? await store.read(id, { revision: expected.before.revisionId }) : null : await store.read(id)
    records.set(id, atRevision(record))
    entries.push({ id, before: referenceOf(record) })
  }
  const projected = projectionStore(store, records, steps)
  await saveDailyCandidates(collection, input, projected)
  return { steps, entries: entries.map(entry => ({ ...entry, transitions: steps.filter(step => step.request.id === entry.id).map(step => step.target) })) }
}

function projectionStore(store, records, steps) {
  const read = async (id, options) => {
    if (!records.has(id)) records.set(id, await store.read(id))
    const record = records.get(id)
    if (!options?.revision || !record) return record
    return { ...record.history.find(item => item.revisionId === options.revision), history: record.history, receipt: record.receipt }
  }
  const append = async request => {
    const current = await read(request.id)
    const document = current ? { schema: SCHEMA, id: request.id, kind: current.kind, history: current.history } : null
    const result = appendRecord(document, request)
    const receipt = { id: request.id, revisionId: result.record.revisionId, digest: result.record.digest }
    const record = { ...result.record, history: result.document.history, receipt }
    records.set(request.id, record)
    steps.push({ request, target: referenceOf(record) })
    return record
  }
  return { read, append }
}
