import { constants } from 'node:fs'
import { lstat, mkdir, open, readdir, realpath, unlink } from 'node:fs/promises'
import { dirname, relative, resolve, sep } from 'node:path'
import { CANONICAL_ROOT, E2_RELATIVE } from './constants.mjs'

const fileIdentity = (value) => [value.dev, value.ino, value.mode, value.uid, value.nlink, value.size, value.mtimeMs].join(':')
const directoryIdentity = (value) => [value.dev, value.ino, value.mode, value.uid].join(':')
const owner = (stat) => typeof process.getuid !== 'function' || stat.uid === process.getuid()
const inside = (root, path) => {
  const offset = relative(root, path)
  return offset.length > 0 && !offset.startsWith('..') && !offset.startsWith('/')
}
const ancestors = (_root, path) => {
  const items = []
  for (let current = dirname(path); ; current = dirname(current)) {
    items.push(current)
    if (current === dirname(current)) break
  }
  return items
}
const snapshotAncestors = async (root, path, effects) => Promise.all(ancestors(root, path).map(async (item) => {
  const stat = await effects.lstat(item)
  if (!stat.isDirectory() || stat.isSymbolicLink() || item.startsWith(root) && !owner(stat)) throw new Error('REAL_E2_UNSAFE_ANCESTOR')
  return [item, directoryIdentity(stat)]
}))
const unchanged = async (before, effects) => {
  for (const [path, expected] of before) if (directoryIdentity(await effects.lstat(path)) !== expected) throw new Error('REAL_E2_PATH_RACE')
}
const safeDirectory = (stat, exactMode = null) => stat.isDirectory() && !stat.isSymbolicLink() && owner(stat) &&
  (exactMode == null || (stat.mode & 0o777) === exactMode)
const sameFile = (left, right) => left?.dev === right?.dev && left?.ino === right?.ino
const removeOwned = async (path, identity, effects) => {
  const current = await effects.lstat(path).catch(() => null)
  if (sameFile(current, identity) && current.nlink === 1 && !current.isSymbolicLink()) await effects.unlink(path)
}

export const roots = (overrides = {}) => {
  const root = overrides.canonicalRoot ?? CANONICAL_ROOT
  return { root, e2: resolve(root, E2_RELATIVE) }
}

export const exactE2Path = (path, name, overrides = {}) => path === `${roots(overrides).e2}/${name}`

const safeReadWith = async (path, allowedModes, root, overrides = {}) => {
  const effects = { lstat, open, realpath, ...overrides }
  if (!inside(root, path)) throw new Error('REAL_E2_CANONICAL_PATH_REQUIRED')
  const parents = await snapshotAncestors(root, path, effects)
  const before = await effects.lstat(path)
  if (!before.isFile() || before.isSymbolicLink() || before.nlink !== 1 || !owner(before) || !allowedModes.includes(before.mode & 0o777)) throw new Error('REAL_E2_UNSAFE_ARTIFACT')
  const handle = await effects.open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    const opened = await handle.stat()
    if (opened.dev !== before.dev || opened.ino !== before.ino) throw new Error('REAL_E2_PATH_RACE')
    const bytes = await handle.readFile('utf8')
    if (fileIdentity(await handle.stat()) !== fileIdentity(opened)) throw new Error('REAL_E2_PATH_RACE')
    await unchanged(parents, effects)
    return bytes
  } finally { await handle.close() }
}

export const safeStage1Read = async (path, overrides = {}) => safeReadWith(path, [0o400, 0o444, 0o644], roots(overrides).root, overrides)

export const safeE2Read = async (path, overrides = {}) => safeReadWith(path, [0o400], roots(overrides).e2, overrides)

// E2 is the default for callers in this module family. Stage 1 reads must opt
// in explicitly so a mutable Stage 1 policy cannot weaken captured evidence.
export const safeRead = safeE2Read

export const safeJson = async (path, overrides = {}) => {
  try { return JSON.parse(await safeRead(path, overrides)) } catch (error) {
    if (error.message?.startsWith('REAL_E2_')) throw error
    throw new Error('REAL_E2_INVALID_JSON')
  }
}

export const safeDirectoryList = async (path, overrides = {}) => {
  const effects = { lstat, readdir, ...overrides }
  const before = await effects.lstat(path)
  if (!before.isDirectory() || before.isSymbolicLink() || !owner(before)) throw new Error('REAL_E2_UNSAFE_DIRECTORY')
  const names = await effects.readdir(path)
  if (directoryIdentity(await effects.lstat(path)) !== directoryIdentity(before)) throw new Error('REAL_E2_PATH_RACE')
  return names
}

export const prepareDirectory = async (overrides = {}) => {
  const effects = { mkdir, lstat, ...overrides }
  const { root, e2 } = roots(overrides)
  const rootStat = await effects.lstat(root)
  if (!safeDirectory(rootStat)) throw new Error('REAL_E2_UNSAFE_DIRECTORY')
  const validated = [[root, directoryIdentity(rootStat)]]
  let current = root
  for (const component of relative(root, e2).split(sep)) {
    current = resolve(current, component)
    let stat = await effects.lstat(current).catch((error) => error?.code === 'ENOENT' ? null : Promise.reject(error))
    if (!stat) {
      await unchanged(validated, effects)
      await effects.mkdir(current, { mode: 0o700 })
      stat = await effects.lstat(current)
      if (!safeDirectory(stat, 0o700)) throw new Error('REAL_E2_UNSAFE_DIRECTORY')
    } else if (!safeDirectory(stat, current === e2 ? 0o700 : null)) throw new Error('REAL_E2_UNSAFE_DIRECTORY')
    validated.push([current, directoryIdentity(stat)])
    await unchanged(validated, effects)
  }
  return e2
}

const writePublication = async (path, value, parents, overrides) => {
  const effects = { lstat, unlink, ...overrides, open: overrides.publicationOpen ?? open }
  let handle
  let identity
  try {
    handle = await effects.open(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o400)
    identity = await handle.stat()
    await handle.writeFile(`${JSON.stringify(value, null, 2)}\n`, 'utf8')
    await handle.sync()
    await handle.chmod(0o400)
    const final = await handle.stat()
    if (!sameFile(identity, final) || final.nlink !== 1 || !owner(final) || (final.mode & 0o777) !== 0o400) throw new Error('REAL_E2_UNSAFE_PUBLICATION')
    await unchanged(parents, effects)
    const leaf = await effects.lstat(path)
    if (!sameFile(final, leaf) || !leaf.isFile() || leaf.isSymbolicLink() || leaf.nlink !== 1 || (leaf.mode & 0o777) !== 0o400) throw new Error('REAL_E2_PATH_RACE')
    await unchanged(parents, effects)
    return final
  } catch (error) {
    if (identity) await removeOwned(path, identity, effects).catch(() => undefined)
    throw error
  } finally { await handle?.close().catch(() => undefined) }
}

export const publishGroup = async (entries, overrides = {}) => {
  const effects = { lstat: overrides.publicationLstat ?? lstat, unlink: overrides.unlink ?? unlink }
  const { e2 } = roots(overrides)
  const publicationRoot = overrides.publicationRoot ?? e2
  if (!entries.length || entries.some(([path]) => !inside(publicationRoot, path))) throw new Error('REAL_E2_CANONICAL_PATH_REQUIRED')
  const parentSnapshots = await Promise.all(entries.map(([path]) => snapshotAncestors(publicationRoot, path, effects)))
  const owned = []
  try {
    for (let index = 0; index < entries.length; index += 1) {
      const [path, value] = entries[index]
      const stat = await writePublication(path, value, parentSnapshots[index], { ...overrides, lstat: effects.lstat })
      owned.push([path, stat.dev, stat.ino])
    }
  } catch (error) {
    await Promise.all(owned.map(async ([path, dev, ino]) => {
      const current = await effects.lstat(path).catch(() => null)
      if (current?.dev === dev && current?.ino === ino && current.nlink === 1 && !current.isSymbolicLink()) await effects.unlink(path)
    }))
    throw error
  }
}

export const publish = async (path, value, overrides = {}) => {
  const effects = { lstat, ...overrides }
  const publicationRoot = overrides.publicationRoot ?? roots(overrides).e2
  if (!inside(publicationRoot, path)) throw new Error('REAL_E2_CANONICAL_PATH_REQUIRED')
  const parents = await snapshotAncestors(publicationRoot, path, effects)
  await writePublication(path, value, parents, overrides)
  return value
}
