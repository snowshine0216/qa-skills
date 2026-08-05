import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { link, lstat, mkdir, open, readdir, realpath, unlink } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve } from 'node:path'

const syncDirectory = async root => {
  const directory = await open(root, 'r')
  try { await directory.sync() } finally { await directory.close() }
}

const removeIfPresent = async path => {
  try { await unlink(path) } catch (error) { if (error.code !== 'ENOENT') throw error }
}

export const writeExclusive = async (root, name, value) => {
  const path = join(root, name)
  const temporaryPath = join(root, `.${name}.${randomUUID()}.tmp`)
  try {
    const handle = await open(temporaryPath, 'wx', 0o600)
    try { await handle.writeFile(`${JSON.stringify(value, null, 2)}\n`, 'utf8'); await handle.sync() } finally { await handle.close() }
    await link(temporaryPath, path)
    await syncDirectory(root)
  } finally { await removeIfPresent(temporaryPath); await syncDirectory(root) }
}

const inspectDirectory = async path => {
  const value = await lstat(path)
  if (value.isSymbolicLink() || !value.isDirectory()) throw new Error(`${path} must be a real directory`)
}

export const ensureDraftRoot = async (stateRoot, root, create) => {
  try { await inspectDirectory(stateRoot) } catch (error) {
    if (error.code !== 'ENOENT' || !create) return error.code === 'ENOENT' ? false : Promise.reject(error)
    await mkdir(stateRoot, { recursive: true }); await inspectDirectory(stateRoot)
  }
  const canonicalParent = await realpath(stateRoot)
  try { await inspectDirectory(root) } catch (error) {
    if (error.code !== 'ENOENT' || !create) return error.code === 'ENOENT' ? false : Promise.reject(error)
    await mkdir(root); await inspectDirectory(root)
  }
  if (await realpath(root) !== join(canonicalParent, 'evaluation-drafts')) throw new Error('Evaluation draft root escapes its state root')
  return true
}

const confinedPath = (root, name) => {
  const path = resolve(root, name)
  const offset = relative(resolve(root), path)
  if (!offset || offset.startsWith('..') || isAbsolute(offset)) throw new Error('Evaluation draft path escapes its state root')
  return path
}

const readRegularFile = async (root, entry) => {
  if (!entry.isFile() || entry.isSymbolicLink()) throw new Error(`Evaluation draft ${entry.name} is not a regular file`)
  const handle = await open(confinedPath(root, entry.name), constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    if (!(await handle.stat()).isFile()) throw new Error(`Evaluation draft ${entry.name} changed file type`)
    return { name: entry.name, text: await handle.readFile('utf8') }
  } finally { await handle.close() }
}

export const readDraftFiles = async root => Promise.all(
  (await readdir(root, { withFileTypes: true }))
    .filter(entry => entry.name.endsWith('.json')).toSorted((left, right) => left.name.localeCompare(right.name))
    .map(entry => readRegularFile(root, entry)),
)
