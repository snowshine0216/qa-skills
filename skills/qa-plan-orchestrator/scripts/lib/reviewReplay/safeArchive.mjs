import { constants } from 'node:fs'
import { lstat, mkdir, open, readdir, rm } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { ARCHIVE_TEMP_RE, installImmutableFile, removeVerifiedArchiveTemp } from './atomicArchiveFile.mjs'
import { digest, syncDirectory } from './io.mjs'

const SAFE_SEGMENT_RE = /^[a-zA-Z0-9._-]+$/

async function optionalStat(path) {
  try { return await lstat(path) } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
}

function safeSegment(name, label) {
  if (typeof name !== 'string' || !SAFE_SEGMENT_RE.test(name) || ['.', '..'].includes(name)) {
    throw new Error(`UNSAFE_ARCHIVE_PATH: ${label}`)
  }
  return name
}

function confinedChild(parent, name, label) {
  safeSegment(name, label)
  const path = resolve(parent, name)
  if (dirname(path) !== resolve(parent) || basename(path) !== name) throw new Error(`UNSAFE_ARCHIVE_PATH: ${label}`)
  return path
}

async function ensureDirectory(parent, name, label, { create = true } = {}) {
  const path = confinedChild(parent, name, label)
  let entry = await optionalStat(path)
  let created = false
  if (!entry) {
    if (!create) throw new Error(`ARCHIVE_INCOMPLETE: ${label}`)
    try { await mkdir(path); created = true } catch (error) { if (error?.code !== 'EEXIST') throw error }
    entry = await optionalStat(path)
  }
  if (!entry?.isDirectory() || entry.isSymbolicLink()) throw new Error(`UNSAFE_ARCHIVE_DIRECTORY: ${label}`)
  return { path, created }
}

export async function safeArchiveRoot(outputDir, name) {
  if (isAbsolute(name) || relative(resolve(outputDir), resolve(outputDir, name)).startsWith('..')) {
    throw new Error(`UNSAFE_ARCHIVE_PATH: ${name}`)
  }
  return (await ensureDirectory(resolve(outputDir), name, `archive root ${name}`)).path
}

export async function readRegularNoFollow(path, label = path) {
  let handle
  try { handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW) }
  catch (error) { throw new Error(`UNSAFE_ARCHIVE_FILE: ${label} (${error.message})`) }
  try {
    const entry = await handle.stat()
    if (!entry.isFile()) throw new Error(`UNSAFE_ARCHIVE_FILE: ${label}`)
    return await handle.readFile()
  } finally { await handle.close() }
}

function safeRelative(base, path, label) {
  if (typeof path !== 'string' || isAbsolute(path)) throw new Error(`UNSAFE_ARCHIVE_PATH: ${label}`)
  const segments = path.split('/')
  for (const segment of segments) safeSegment(segment, label)
  const target = resolve(base, ...segments)
  const delta = relative(resolve(base), target)
  if (!delta || delta.startsWith('..') || isAbsolute(delta)) throw new Error(`UNSAFE_ARCHIVE_PATH: ${label}`)
  return { segments, target }
}

async function ensureParents(base, segments, label, create) {
  let parent = base
  for (const segment of segments.slice(0, -1)) parent = (await ensureDirectory(parent, segment, label, { create })).path
  return parent
}

async function inspectImmutableTarget(base, row) {
  const { segments, target } = safeRelative(base, row.path, row.path)
  const entry = await optionalStat(target)
  if (!entry) return { ...row, target, exists: false }
  if (!entry.isFile() || entry.isSymbolicLink()) throw new Error(`UNSAFE_ARCHIVE_FILE: ${row.path}`)
  const current = await readRegularNoFollow(target, row.path)
  if (digest(current) !== digest(row.bytes)) throw new Error(`ARCHIVE_CONFLICT: ${row.path}`)
  return { ...row, segments, target, exists: true }
}

function expectedShape(files) {
  const expectedFiles = new Set(files.map(({ path }) => path))
  const expectedDirectories = new Set(files.flatMap(({ path }) => {
    const segments = path.split('/').slice(0, -1)
    return segments.map((_, index) => segments.slice(0, index + 1).join('/'))
  }))
  return { expectedFiles, expectedDirectories }
}

async function actualShape(base, prefix = '') {
  const files = new Set()
  const directories = new Set()
  for (const entry of await readdir(base, { withFileTypes: true })) {
    safeSegment(entry.name, `archive entry ${entry.name}`)
    const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name
    const path = join(base, entry.name)
    const current = await lstat(path)
    if (current.isSymbolicLink()) throw new Error(`UNSAFE_ARCHIVE_FILE: ${relativePath}`)
    if (current.isFile()) files.add(relativePath)
    else if (current.isDirectory()) {
      directories.add(relativePath)
      const nested = await actualShape(path, relativePath)
      nested.files.forEach((value) => files.add(value))
      nested.directories.forEach((value) => directories.add(value))
    } else throw new Error(`UNSAFE_ARCHIVE_FILE: ${relativePath}`)
  }
  return { files, directories }
}

async function assertArchiveShape(base, files, complete) {
  const expected = expectedShape(files)
  const actual = await actualShape(base)
  const unexpected = [...actual.files].find((path) => !expected.expectedFiles.has(path))
    ?? [...actual.directories].find((path) => !expected.expectedDirectories.has(path))
  if (unexpected) throw new Error(`ARCHIVE_UNEXPECTED_ENTRY: ${unexpected}`)
  if (complete) {
    const missing = [...expected.expectedFiles].find((path) => !actual.files.has(path))
      ?? [...expected.expectedDirectories].find((path) => !actual.directories.has(path))
    if (missing) throw new Error(`ARCHIVE_INCOMPLETE: ${missing}`)
  }
}

async function cleanupArchiveTemps(base) {
  for (const entry of await readdir(base, { withFileTypes: true })) {
    const path = join(base, entry.name)
    if (entry.name.startsWith('.archive-tmp-')) {
      if (!ARCHIVE_TEMP_RE.test(entry.name)) throw new Error(`UNSAFE_ARCHIVE_TEMP: ${entry.name}`)
      await removeVerifiedArchiveTemp(path)
    } else if (entry.isDirectory() && !entry.isSymbolicLink()) await cleanupArchiveTemps(path)
  }
}

async function writeImmutableRows(base, files, { afterRow, afterPartialTemp, afterTempFsync, exact = false } = {}) {
  await cleanupArchiveTemps(base)
  if (exact) await assertArchiveShape(base, files, false)
  const checked = await Promise.all(files.map((row) => inspectImmutableTarget(base, row)))
  for (const row of checked) {
    await ensureParents(base, row.path.split('/'), row.path, true)
    if (!row.exists) {
      await installImmutableFile({ target: row.target, bytes: row.bytes, label: row.path,
        hooks: { afterPartialTemp, afterTempFsync } })
    }
    const current = await readRegularNoFollow(row.target, row.path)
    if (digest(current) !== digest(row.bytes)) throw new Error(`ARCHIVE_CONFLICT: ${row.path}`)
    await syncDirectory(dirname(row.target))
    await afterRow?.(row.path)
  }
  if (exact) {
    await assertArchiveShape(base, files, true)
    await Promise.all(files.map((row) => inspectImmutableTarget(base, row)))
  }
  await syncDirectory(base)
}

export async function publishImmutableArchive(outputDir, rootName, leafName, files, options = {}) {
  const root = await safeArchiveRoot(outputDir, rootName)
  const leaf = await ensureDirectory(root, leafName, `archive leaf ${leafName}`)
  await writeImmutableRows(leaf.path, files, { ...options, exact: true })
  return leaf.path
}

export async function publishImmutableFiles(outputDir, rootName, files) {
  const root = await safeArchiveRoot(outputDir, rootName)
  await writeImmutableRows(root, files)
  return root
}

export async function safeArchiveFileEntry(directory, name, { optional = false } = {}) {
  const path = confinedChild(directory, name, `archive file ${name}`)
  const entry = await optionalStat(path)
  if (!entry && optional) return null
  if (!entry?.isFile() || entry.isSymbolicLink()) throw new Error(`UNSAFE_ARCHIVE_FILE: ${name}`)
  return { path, entry }
}

export async function removeSafeArchiveFile(directory, name) {
  const file = await safeArchiveFileEntry(directory, name, { optional: true })
  if (file) await rm(file.path, { force: true })
}
