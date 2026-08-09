import { createHash } from 'node:crypto'
import { lstat, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

function regularFileError(path, kind) {
  return new Error(`frozen evidence ${kind} is not a regular file: ${path}`)
}

export async function readRegularFile(path, kind = 'file') {
  const info = await lstat(path)
  if (info.isSymbolicLink()) throw new Error(`frozen evidence ${kind} is a symbolic link: ${path}`)
  if (!info.isFile()) throw regularFileError(path, kind)
  return readFile(path)
}

export async function readHashedFile(path, kind = 'file') {
  const bytes = await readRegularFile(path, kind)
  return { bytes, byteSize: bytes.length, sha256: sha256(bytes) }
}

function parseJsonBytes(bytes, path, kind) {
  try {
    return JSON.parse(bytes.toString('utf8'))
  } catch (error) {
    throw new Error(`frozen evidence ${kind} is not valid JSON: ${path}`, { cause: error })
  }
}

// One immutable manifest read: the bytes, parse result, and digest always
// describe the same file observation. Callers pass this snapshot onward rather
// than reopening a mutable operator path between validation and publication.
export async function readFrozenManifestSnapshot(manifestPath) {
  const { bytes, sha256: manifestDigest } = await readHashedFile(manifestPath, 'manifest')
  return Object.freeze({
    manifestPath,
    manifestDigest,
    manifest: Object.freeze(parseJsonBytes(bytes, manifestPath, 'manifest')),
  })
}

export async function assertPathFreeOfSymlinks({ root, relativePath, allowMissing = false, kind = 'path' }) {
  const parts = relativePath.split('/')
  const paths = parts.reduce((all, part) => [...all, join(all.at(-1), part)], [root])
  for (const path of paths) {
    try {
      const info = await lstat(path)
      if (info.isSymbolicLink()) throw new Error(`frozen evidence ${kind} contains a symbolic link: ${path}`)
    } catch (error) {
      if (error?.code === 'ENOENT' && allowMissing) return
      throw error
    }
  }
}

export async function readJsonFile(path, kind = 'JSON file') {
  const bytes = await readRegularFile(path, kind)
  return parseJsonBytes(bytes, path, kind)
}

export async function readJsonIfPresent(path) {
  try {
    return await readJsonFile(path, 'runtime')
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
}
