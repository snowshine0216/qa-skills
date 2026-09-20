import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { link, lstat, open, rm } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { digest, syncDirectory } from './io.mjs'

export const ARCHIVE_TEMP_RE = /^\.archive-tmp-[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}-[a-f0-9]{64}$/i

async function readRegularNoFollow(path, label) {
  let handle
  try { handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW) }
  catch (error) { throw new Error(`UNSAFE_ARCHIVE_FILE: ${label} (${error.message})`) }
  try {
    const entry = await handle.stat()
    if (!entry.isFile()) throw new Error(`UNSAFE_ARCHIVE_FILE: ${label}`)
    return await handle.readFile()
  } finally { await handle.close() }
}

async function writeAll(handle, bytes) {
  const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes)
  let offset = 0
  while (offset < buffer.length) {
    const { bytesWritten } = await handle.write(buffer, offset, buffer.length - offset, null)
    if (!bytesWritten) throw new Error('ARCHIVE_TEMP_WRITE_STALLED')
    offset += bytesWritten
  }
}

async function removeOwnedTemp(path, identity) {
  const current = await lstat(path).catch((error) => error?.code === 'ENOENT' ? null : Promise.reject(error))
  if (!current) return
  if (!current.isFile() || current.isSymbolicLink() || current.dev !== identity.dev || current.ino !== identity.ino) {
    throw new Error(`ARCHIVE_TEMP_OWNERSHIP_LOST: ${basename(path)}`)
  }
  await rm(path, { force: true })
}

async function openUniqueTemp(parent, expectedSha) {
  const name = `.archive-tmp-${randomUUID()}-${expectedSha}`
  const path = join(parent, name)
  const flags = constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW
  const handle = await open(path, flags, 0o600)
  return { handle, path, identity: await handle.stat() }
}

export async function installImmutableFile({ target, bytes, label, hooks = {} }) {
  const parent = dirname(target)
  const expectedSha = digest(bytes)
  const temporary = await openUniqueTemp(parent, expectedSha)
  const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes)
  const split = Math.ceil(buffer.length / 2)
  let closed = false
  try {
    await writeAll(temporary.handle, buffer.subarray(0, split))
    await temporary.handle.sync()
    await hooks.afterPartialTemp?.({ path: label, target, tempPath: temporary.path })
    await writeAll(temporary.handle, buffer.subarray(split))
    await temporary.handle.sync()
    await temporary.handle.close()
    closed = true
    await hooks.afterTempFsync?.({ path: label, target, tempPath: temporary.path })
  } catch (error) {
    if (!closed) await temporary.handle.close()
    throw error
  }
  try {
    await link(temporary.path, target)
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error
    let conflict
    try {
      const current = await readRegularNoFollow(target, label)
      if (digest(current) !== expectedSha) conflict = new Error(`ARCHIVE_CONFLICT: ${label}`)
    } catch (readError) { conflict = readError }
    await removeOwnedTemp(temporary.path, temporary.identity)
    if (conflict) throw conflict
    await syncDirectory(parent)
    return target
  }
  await syncDirectory(parent)
  await removeOwnedTemp(temporary.path, temporary.identity)
  await syncDirectory(parent)
  return target
}

export async function removeVerifiedArchiveTemp(path) {
  const name = basename(path)
  if (!ARCHIVE_TEMP_RE.test(name)) throw new Error(`UNSAFE_ARCHIVE_TEMP: ${name}`)
  const entry = await lstat(path)
  if (!entry.isFile() || entry.isSymbolicLink()) throw new Error(`UNSAFE_ARCHIVE_TEMP: ${name}`)
  await rm(path, { force: true })
  await syncDirectory(dirname(path))
}
