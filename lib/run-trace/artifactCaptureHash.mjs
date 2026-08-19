import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'

const MAX_HASH_BYTES = 8 * 1024 * 1024

/** Hex digest, or null when the file is larger than 8 MiB or unreadable. */
export async function sha256OfFile({ path, bytes }) {
  if (!Number.isFinite(bytes) || bytes > MAX_HASH_BYTES) return null
  return hashStreamCapped({ path, maxBytes: MAX_HASH_BYTES })
}

function createSettler({ stream, resolve }) {
  let settled = false
  return function settle(value) {
    if (settled) return
    settled = true
    stream.destroy()
    resolve(value)
  }
}

function hashStreamCapped({ path, maxBytes }) {
  return new Promise((resolve) => {
    const hash = createHash('sha256')
    const stream = createReadStream(path)
    const settle = createSettler({ stream, resolve })
    listenCappedHash({ stream, hash, maxBytes, settle })
  })
}

function listenCappedHash({ stream, hash, maxBytes, settle }) {
  let hashed = 0
  stream.on('error', () => settle(null))
  stream.on('end', () => settle(hash.digest('hex')))
  stream.on('data', (chunk) => {
    if (hashed + chunk.length > maxBytes) return settle(null)
    hashed += chunk.length
    hash.update(chunk)
  })
}
