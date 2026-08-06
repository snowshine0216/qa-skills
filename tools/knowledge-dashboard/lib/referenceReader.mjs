import { createHash } from 'node:crypto'
import { readConfinedChunk } from './pathPolicy.mjs'

export const referenceId = (scope, path) => `ref:${createHash('sha256').update(`${scope}:${path}`).digest('hex').slice(0, 24)}`

const indexEntries = entries => entries.reduce((index, entry) => {
  if (index.has(entry.id)) throw new Error(`Duplicate reference ID "${entry.id}"`)
  return new Map([...index, [entry.id, Object.freeze({ ...entry })]])
}, new Map())

const boundedReadOptions = (entry, offset, options) => {
  if (entry.max_bytes === undefined) return { ...options, offset }
  if (!Number.isSafeInteger(entry.max_bytes) || entry.max_bytes < 1) throw new Error(`Reference "${entry.id}" has an invalid preview limit`)
  if (offset >= entry.max_bytes) throw new Error(`Reference preview limit reached for "${entry.id}"`)
  return { ...options, offset, limit: Math.min(options.limit ?? 64 * 1024, entry.max_bytes - offset) }
}

export function createReferenceReader(entries) {
  const index = indexEntries(entries)
  const read = async (id, options = {}) => {
    const entry = index.get(id)
    if (!entry) throw new Error(`Unknown reference "${id}"`)
    const offset = options.offset ?? 0
    const chunk = await readConfinedChunk(entry.root, entry.path, boundedReadOptions(entry, offset, options))
    const truncated = entry.max_bytes !== undefined && chunk.totalBytes > entry.max_bytes && offset + chunk.bytes.length >= entry.max_bytes
    const complete = chunk.complete || truncated
    return Object.freeze({
      id: entry.id,
      label: entry.label,
      path: entry.path,
      content_type: entry.content_type,
      content: chunk.bytes.toString('utf8'),
      bytes: chunk.bytes.length,
      total_bytes: chunk.totalBytes,
      offset,
      next_offset: complete ? null : chunk.nextOffset,
      complete,
      ...(truncated ? { truncated: true } : {}),
      digest: chunk.digest,
    })
  }
  return Object.freeze({ read })
}
