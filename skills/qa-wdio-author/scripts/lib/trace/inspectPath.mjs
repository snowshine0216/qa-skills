import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'

const DEFAULT_MAX_HASH_BYTES = 8 * 1024 * 1024

export function inspectTracePath(path, { maxHashBytes = DEFAULT_MAX_HASH_BYTES } = {}) {
  try {
    const bytes = statSync(path).size
    return {
      present: true,
      bytes,
      sha256: bytes <= maxHashBytes ? createHash('sha256').update(readFileSync(path)).digest('hex') : null,
    }
  } catch {
    return { present: false, bytes: null, sha256: null }
  }
}
