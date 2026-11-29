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

// → { evidence: { key: { mergedPrs, prs, checkedAt } }, warnings: [quarantine entry] }.
// onProgress({ done, total }) after each call; `done` counts keys whose evidence is settled.
export const searchEvidence = async (run, keys, { pause, readAt, batchSize = SEARCH_BATCH, limit = SEARCH_LIMIT, onProgress = () => {} }) => {
  const queue = chunk(keys, batchSize)
  const acc = { evidence: {}, warnings: [], calls: 0, done: 0 }
  while (queue.length) {
    const batch = queue.shift()
    if (acc.calls > 0) await pause()
    acc.calls += 1
    const result = asHits(await callJson(run, batchSearchArgs(batch, limit), `search:${batch[0]}`), batch)
    if (result.ok && result.value.length >= limit && batch.length > 1) {
      const half = Math.ceil(batch.length / 2)
      queue.unshift(batch.slice(0, half), batch.slice(half))
      continue
    }
    if (result.ok) batch.forEach((key) => { acc.evidence[key] = evidenceFor(key, result.value, readAt) })
    else acc.warnings.push(...failedKeys(batch, result.issue))
    acc.done += batch.length
    onProgress({ done: acc.done, total: keys.length })
  }
  return { evidence: acc.evidence, warnings: acc.warnings }
}
