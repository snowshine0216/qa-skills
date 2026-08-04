import { createHash } from 'node:crypto'
import { readConfinedChunk } from './pathPolicy.mjs'

export const referenceId = (scope, path) => `ref:${createHash('sha256').update(`${scope}:${path}`).digest('hex').slice(0, 24)}`

const indexEntries = entries => entries.reduce((index, entry) => {
  if (index.has(entry.id)) throw new Error(`Duplicate reference ID "${entry.id}"`)
  return new Map([...index, [entry.id, Object.freeze({ ...entry })]])
}, new Map())

export function createReferenceReader(entries) {
  const index = indexEntries(entries)
  const read = async (id, options = {}) => {
    const entry = index.get(id)
    if (!entry) throw new Error(`Unknown reference "${id}"`)
    const offset = options.offset ?? 0
    const chunk = await readConfinedChunk(entry.root, entry.path, { ...options, offset })
    return Object.freeze({
      id: entry.id,
      label: entry.label,
      path: entry.path,
      content_type: entry.content_type,
      content: chunk.bytes.toString('utf8'),
      bytes: chunk.bytes.length,
      total_bytes: chunk.totalBytes,
      offset,
      next_offset: chunk.complete ? null : chunk.nextOffset,
      complete: chunk.complete,
      digest: chunk.digest,
    })
  }
  return Object.freeze({ read })
}
