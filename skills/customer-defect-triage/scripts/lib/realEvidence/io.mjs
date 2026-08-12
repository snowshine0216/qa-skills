import { constants } from 'node:fs'
import { lstat, open, readdir, realpath } from 'node:fs/promises'
import { basename, dirname, relative, resolve, sep } from 'node:path'
import { CANONICAL_ROOT, e2Relative } from './constants.mjs'
import { runPublisher } from './publisher.mjs'

const fileIdentity = (value) => [value.dev, value.ino, value.mode, value.uid, value.gid, value.nlink, value.size, value.mtimeMs,
  value.ctimeMs].join(':')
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

export const roots = (overrides = {}) => {
  const fixtureRoot = process.env.NODE_ENV === 'test' ? process.env.CUSTOMER_DEFECT_TRIAGE_TEST_CANONICAL_ROOT : undefined
  const root = overrides.canonicalRoot ?? fixtureRoot ?? CANONICAL_ROOT
  return { root, e2: resolve(root, e2Relative(overrides.attemptVersion ?? 'v2')) }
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
    if (fileIdentity(opened) !== fileIdentity(before) || !opened.isFile() || opened.nlink !== 1 || !owner(opened) ||
      !allowedModes.includes(opened.mode & 0o777)) throw new Error('REAL_E2_PATH_RACE')
    const bytes = await handle.readFile('utf8')
    if (fileIdentity(await handle.stat()) !== fileIdentity(opened)) throw new Error('REAL_E2_PATH_RACE')
    await unchanged(parents, effects)
    return bytes
  } finally { await handle.close() }
}

export const safeStage1Read = async (path, overrides = {}) => safeReadWith(path, [0o400, 0o444, 0o644], roots(overrides).root, overrides)

export const safeDurableRead = async (path, overrides = {}) => safeReadWith(path, [0o400], roots(overrides).root, overrides)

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
  const { root, e2 } = roots(overrides)
  await runPublisher({ action: 'prepare', root, parts: relative(root, e2).split(sep).filter(Boolean) }, overrides)
  return e2
}

export const preparePublicationDirectory = async (directory, overrides = {}) => {
  const { root } = roots(overrides)
  if (!inside(root, directory)) throw new Error('REAL_E2_CANONICAL_PATH_REQUIRED')
  await runPublisher({ action: 'prepare', root, parts: relative(root, directory).split(sep).filter(Boolean) }, overrides)
  return directory
}

const publicationPayload = (entries, publicationRoot, overrides) => {
  if (!entries.length || entries.some(([path]) => !inside(publicationRoot, path))) throw new Error('REAL_E2_CANONICAL_PATH_REQUIRED')
  const directory = dirname(entries[0][0])
  if (entries.some(([path]) => dirname(path) !== directory)) throw new Error('REAL_E2_CANONICAL_PATH_REQUIRED')
  return { action: 'publish', root: publicationRoot, parts: relative(publicationRoot, directory).split(sep).filter(Boolean),
    documents: entries.map(([path, value]) => [basename(path), `${JSON.stringify(value, null, 2)}\n`]),
    ...(overrides.testFault ? { testFault: overrides.testFault } : {}) }
}

const cleanupPublications = async (payload, entries, identities, overrides) => Promise.all(identities.map((identity, index) =>
  runPublisher({ action: 'cleanup', root: payload.root, parts: payload.parts, leaf: basename(entries[index][0]), identity }, overrides)
    .catch(() => undefined)))

export const publishGroup = async (entries, overrides = {}) => {
  const { root } = roots(overrides)
  const publicationRoot = overrides.publicationRoot ?? root
  const payload = publicationPayload(entries, publicationRoot, overrides)
  if (overrides.expectedCommit && await overrides.currentCommit() !== overrides.expectedCommit) throw new Error('REAL_E2_STALE_COMMIT')
  const { identities } = await runPublisher(payload, overrides)
  if (overrides.expectedCommit && await overrides.currentCommit() !== overrides.expectedCommit) {
    await cleanupPublications(payload, entries, identities, overrides)
    throw new Error('REAL_E2_STALE_COMMIT')
  }
  return identities
}

export const publish = async (path, value, overrides = {}) => {
  await publishGroup([[path, value]], overrides)
  return value
}
