import { randomUUID } from 'node:crypto'
import { fsync as fsFsync } from 'node:fs'
import { lstat, mkdir, open, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { assertNoSymlinkComponents } from '../../../../../lib/output.mjs'

export const defaultNow = () => new Date().toISOString()

export const defaultFsync = async (handle) => (
  typeof handle.sync === 'function' ? handle.sync() : fsFsync(handle.fd)
)

export const defaultIsProcessAlive = (pid) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

export const withFsDeps = (deps = {}) => ({
  open,
  mkdir,
  readFile,
  writeFile,
  rename,
  stat,
  lstat,
  unlink,
  fsync: defaultFsync,
  now: defaultNow,
  nonce: randomUUID,
  isProcessAlive: defaultIsProcessAlive,
  afterSnapshot: async () => {},
  beforeTemporaryGeneration: async () => {},
  beforeManifestSwap: async () => {},
  ...deps,
})

export const guardedPath = (root, candidate) => assertNoSymlinkComponents(root, candidate)

export const guardedResolve = (path) => {
  const resolved = resolve(path)
  return assertNoSymlinkComponents(dirname(resolved), resolved)
}

export const readText = async (path, deps) => {
  try {
    return await deps.readFile(path, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
}

export const fsyncFile = async (path, deps) => {
  const handle = await deps.open(path, 'r+')
  try {
    await deps.fsync(handle)
  } finally {
    await handle.close()
  }
}

export const writeAtomicJson = async (path, value, deps) => {
  const root = dirname(path)
  const temporary = `${path}.${deps.nonce()}.tmp`
  guardedPath(root, path)
  guardedPath(root, temporary)
  await deps.writeFile(temporary, `${JSON.stringify(value)}\n`, 'utf8')
  await fsyncFile(temporary, deps)
  await deps.rename(temporary, path)
  return value
}
