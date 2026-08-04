import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat, open, readFile, realpath, stat } from 'node:fs/promises'
import { isAbsolute, relative, resolve } from 'node:path'

const DEFAULT_MAX_BYTES = 512 * 1024

const isOutside = path => path === '..' || path.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) || isAbsolute(path)

export async function resolveConfinedPath(root, requestedPath) {
  if (typeof requestedPath !== 'string' || !requestedPath || isAbsolute(requestedPath)) {
    throw new Error('Confined path must be a non-empty relative path')
  }
  const rootPath = await realpath(root)
  const candidate = resolve(rootPath, requestedPath)
  if (isOutside(relative(rootPath, candidate))) throw new Error('Confined path escapes its root')
  const link = await lstat(candidate)
  if (link.isSymbolicLink()) throw new Error('Symlink previews are not allowed')
  const resolved = await realpath(candidate)
  if (isOutside(relative(rootPath, resolved))) throw new Error('Confined path escapes through a symlink')
  return resolved
}

export async function readConfinedBytes(root, requestedPath, { maxBytes = DEFAULT_MAX_BYTES } = {}) {
  const path = await resolveConfinedPath(root, requestedPath)
  const metadata = await stat(path)
  if (!metadata.isFile()) throw new Error('Confined preview target is not a regular file')
  if (metadata.size > maxBytes) throw new Error(`Preview exceeds the ${maxBytes} bytes limit`)
  return readFile(path)
}

export async function readConfinedText(root, requestedPath, options) {
  return (await readConfinedBytes(root, requestedPath, options)).toString('utf8')
}

const digestFile = async path => {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  return `sha256:${hash.digest('hex')}`
}

const readPrefix = async (path, length) => {
  const buffer = Buffer.alloc(length)
  const handle = await open(path, 'r')
  try { await handle.read(buffer, 0, length, 0) } finally { await handle.close() }
  return buffer
}

export async function readConfinedPreview(root, requestedPath, { maxBytes = DEFAULT_MAX_BYTES } = {}) {
  const path = await resolveConfinedPath(root, requestedPath)
  const metadata = await stat(path)
  if (!metadata.isFile()) throw new Error('Confined preview target is not a regular file')
  const length = Math.min(metadata.size, maxBytes)
  const [bytes, digest] = await Promise.all([readPrefix(path, length), digestFile(path)])
  return { bytes, digest, totalBytes: metadata.size, truncated: metadata.size > length }
}

export async function readConfinedChunk(root, requestedPath, { offset = 0, limit = 64 * 1024 } = {}) {
  if (!Number.isSafeInteger(offset) || offset < 0) throw new Error('Chunk offset must be a non-negative integer')
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > DEFAULT_MAX_BYTES) throw new Error('Chunk limit is invalid')
  const path = await resolveConfinedPath(root, requestedPath)
  const metadata = await stat(path)
  if (!metadata.isFile()) throw new Error('Confined reference target is not a regular file')
  if (offset > metadata.size) throw new Error('Chunk offset exceeds the file size')
  const length = Math.min(limit, metadata.size - offset)
  const bytes = Buffer.alloc(length)
  const handle = await open(path, 'r')
  try { await handle.read(bytes, 0, length, offset) } finally { await handle.close() }
  const nextOffset = offset + length
  return {
    bytes,
    digest: await digestFile(path),
    totalBytes: metadata.size,
    nextOffset,
    complete: nextOffset >= metadata.size,
  }
}
