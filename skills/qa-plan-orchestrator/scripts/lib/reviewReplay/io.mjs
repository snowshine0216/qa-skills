import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, mkdir, open, readFile, rename, writeFile } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'

export const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
export const jsonBytes = (value) => `${JSON.stringify(value, null, 2)}\n`

export async function readJsonBytes(path, label = path) {
  let bytes
  try { bytes = await readFile(path, 'utf8') } catch (error) {
    throw new Error(`${label} is unreadable: ${error.message}`)
  }
  try { return { bytes, value: JSON.parse(bytes) } } catch (error) {
    throw new Error(`${label} is malformed JSON: ${error.message}`)
  }
}

export async function writeJson(path, value) {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, jsonBytes(value), 'utf8')
  return path
}

export async function writeJsonAtomic(path, value) {
  await mkdir(dirname(path), { recursive: true })
  const temporary = join(dirname(path), `.${basename(path)}.${process.pid}.${randomUUID()}.tmp`)
  await writeBytesExclusiveDurable(temporary, jsonBytes(value))
  await rename(temporary, path)
  await syncDirectory(dirname(path))
  return path
}

export async function writeBytesExclusiveDurable(path, bytes) {
  await mkdir(dirname(path), { recursive: true })
  const flags = constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW
  const handle = await open(path, flags, 0o600)
  try { await handle.writeFile(bytes); await handle.sync() } finally { await handle.close() }
  return path
}

export async function syncDirectory(path) {
  const handle = await open(path, 'r')
  try { await handle.sync() } catch (error) {
    if (!['EINVAL', 'ENOTSUP'].includes(error?.code)) throw error
  } finally { await handle.close() }
}

export function confinedPath(root, rel, label = 'path') {
  if (!rel || isAbsolute(rel)) throw new Error(`${label} must be relative: ${rel}`)
  const target = resolve(root, rel)
  const delta = relative(resolve(root), target)
  if (delta.startsWith('..') || isAbsolute(delta)) throw new Error(`${label} escapes its root: ${rel}`)
  return target
}

export async function regularFile(path, label = path) {
  const stat = await lstat(path).catch(() => null)
  if (!stat?.isFile() || stat.isSymbolicLink()) throw new Error(`${label} must be a regular file`)
  return path
}

export async function copyBytes(source, destination) {
  const bytes = await readFile(source)
  await mkdir(dirname(destination), { recursive: true })
  await writeFile(destination, bytes)
  return { path: destination, bytes, sha256: digest(bytes) }
}

export async function archiveIfPresent(path, suffix) {
  const stat = await lstat(path).catch(() => null)
  if (!stat) return null
  const archived = `${path}.stale-${suffix}`
  await rename(path, archived)
  return archived
}

export const dispatchManifest = ({ agentName, label, task, outputFile }) => ({
  requests: [{ dispatch: { agentName, args: {
    task, label, mode: 'run', runtime: 'subagent', output_file: outputFile,
    dispatch_receipt_path: `${outputFile}.dispatch-receipt.json`,
  } } }],
})
