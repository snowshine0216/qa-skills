// Defect-evidence search, batched (plan D1–D3, 2026-11-29): one `gh search prs K1 OR K2 … in:title` per batch
// instead of one call per key. The OR query only widens what is fetched; each key still counts only the hits
// whose title names it (evidenceFor), so a batch gives the same evidence as one search per key (checked live
// on 1,084 cached keys). A batch that fills the result limit may be cut off, so it is split and re-searched.
import { callJson } from './fetch.mjs'
import { evidenceFor } from './evidence.mjs'

export const SEARCH_BATCH = 25
export const SEARCH_LIMIT = 100

export const chunk = (items, size) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size))

const orQuery = (keys) => keys.flatMap((key, i) => (i ? ['OR', key] : [key]))

export const batchSearchArgs = (keys, limit = SEARCH_LIMIT) =>
  ['search', 'prs', ...orQuery(keys), 'in:title', '--owner', 'mstr-kiai', '--merged', '--limit', String(limit), '--json', 'repository,number,title']

const failedKeys = (keys, issue) => keys.map((key) => ({ ref: `search:${key}`, reason: issue.reason, detail: issue.detail }))

const asHits = (result, keys) => {
  if (!result.ok) return result
  return Array.isArray(result.value) ? result : { ok: false, issue: { ref: `search:${keys[0]}`, reason: 'NOT_A_LIST', detail: null } }
}

const merge = (a, b) => ({ evidence: { ...a.evidence, ...b.evidence }, warnings: [...a.warnings, ...b.warnings] })

const settled = (batch, result, readAt) => (result.ok
  ? { evidence: Object.fromEntries(batch.map((key) => [key, evidenceFor(key, result.value, readAt)])), warnings: [] }
  : { evidence: {}, warnings: failedKeys(batch, result.issue) })

// One batch, depth first: a batch that fills the limit may be cut off, so its halves are searched instead.
const searchBatch = async (io, batch) => {
  await io.beforeCall()
  const result = asHits(await callJson(io.run, batchSearchArgs(batch, io.limit), `search:${batch[0]}`), batch)
  if (result.ok && result.value.length >= io.limit && batch.length > 1) {
    const half = Math.ceil(batch.length / 2)
    return merge(await searchBatch(io, batch.slice(0, half)), await searchBatch(io, batch.slice(half)))
  }
  io.settledKeys(batch.length)
  return settled(batch, result, io.readAt)
}

// → { evidence: { key: { mergedPrs, prs, checkedAt } }, warnings: [quarantine entry] }. Batches run one after
// another, `pause` before every call but the first; onProgress({ done, total }) after each settled batch.
export const searchEvidence = async (run, keys, { pause, readAt, batchSize = SEARCH_BATCH, limit = SEARCH_LIMIT, onProgress = () => {} }) => {
  let calls = 0 // the I/O pacing and progress counters of this one read
  let done = 0
  const io = {
    run, readAt, limit,
    beforeCall: async () => { if (calls++ > 0) await pause() },
    settledKeys: (n) => { done += n; onProgress({ done, total: keys.length }) },
  }
  return chunk(keys, batchSize).reduce(async (acc, batch) => merge(await acc, await searchBatch(io, batch)), Promise.resolve({ evidence: {}, warnings: [] }))
}
