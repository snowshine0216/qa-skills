import { lstat, readFile, realpath, stat } from 'node:fs/promises'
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
