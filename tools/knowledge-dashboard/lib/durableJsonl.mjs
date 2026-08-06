import { constants } from 'node:fs'
import { lstat, mkdir, open } from 'node:fs/promises'
import { dirname, isAbsolute, relative, resolve } from 'node:path'

const unsafe = message => { throw new Error(`Durable JSONL path is unsafe or redirected: ${message}`) }
const validateSafeRoot = async (path, safeRoot) => {
  if (!safeRoot) return
  const root = resolve(safeRoot)
  const offset = relative(root, resolve(path))
  if (!offset || offset.startsWith('..') || isAbsolute(offset)) unsafe('file escapes its confined root')
  const entry = await lstat(root)
  if (entry.isSymbolicLink() || !entry.isDirectory()) {
    unsafe('confined root is not a real directory')
  }
}
const openExisting = async (path, flags, safeRoot) => {
  await validateSafeRoot(path, safeRoot)
  let handle
  try { handle = await open(path, flags | constants.O_NOFOLLOW) } catch (error) {
    if (['ELOOP', 'EMLINK'].includes(error.code)) unsafe('event file is symbolic')
    throw error
  }
  const entry = await handle.stat()
  if (!entry.isFile() || (safeRoot && entry.nlink !== 1)) {
    await handle.close()
    unsafe('event file is not one confined regular file')
  }
  return { handle, identity: `${entry.dev}:${entry.ino}` }
}
const readBytes = async (path, safeRoot) => {
  try {
    const opened = await openExisting(path, constants.O_RDONLY, safeRoot)
    try { return { bytes: await opened.handle.readFile(), identity: opened.identity } } finally { await opened.handle.close() }
  } catch (error) {
    if (error.code === 'ENOENT') return Buffer.alloc(0)
    throw error
  }
}

const parseCommitted = bytes => {
  const lastNewline = bytes.lastIndexOf(0x0a)
  const committedBytes = lastNewline + 1
  const committed = bytes.subarray(0, committedBytes).toString('utf8')
  const lines = committed ? committed.slice(0, -1).split('\n') : []
  const records = lines.map((line, index) => {
    if (!line) throw new Error(`Committed JSONL record ${index} is empty`)
    try { return JSON.parse(line) } catch { throw new Error(`Committed JSONL record ${index} is invalid JSON`) }
  })
  return Object.freeze({ records, committedBytes, hasIncompleteTail: committedBytes < bytes.length })
}

const inspect = async (path, safeRoot) => {
  const result = await readBytes(path, safeRoot)
  if (Buffer.isBuffer(result)) return { ...parseCommitted(result), identity: null }
  return { ...parseCommitted(result.bytes), identity: result.identity }
}

const syncDirectory = async path => {
  const handle = await open(path, 'r')
  try { await handle.sync() } finally { await handle.close() }
}

const recoverTail = async (path, state, safeRoot) => {
  if (!state.hasIncompleteTail) return
  const opened = await openExisting(path, constants.O_RDWR, safeRoot)
  if (opened.identity !== state.identity) { await opened.handle.close(); unsafe('event file changed during recovery') }
  try { await opened.handle.truncate(state.committedBytes); await opened.handle.sync() } finally { await opened.handle.close() }
}

const openAppend = async (path, state, safeRoot) => {
  await validateSafeRoot(path, safeRoot)
  try {
    const handle = await open(
      path,
      constants.O_APPEND | constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW,
      0o600,
    )
    if (state.identity) { await handle.close(); unsafe('event file disappeared during append') }
    return { handle, created: true }
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    const opened = await openExisting(path, constants.O_APPEND | constants.O_WRONLY, safeRoot)
    if (state.identity !== opened.identity) { await opened.handle.close(); unsafe('event file changed during append') }
    return { handle: opened.handle, created: false }
  }
}

export async function readDurableJsonl(path, { safeRoot } = {}) {
  return (await inspect(path, safeRoot)).records
}

export async function preflightDurableJsonl(path, { safeRoot } = {}) {
  const state = await inspect(path, safeRoot)
  await recoverTail(path, state, safeRoot)
  return state.records
}

export async function syncExistingDurableJsonl(path, record, {
  assertFence = async () => {}, afterFsync = async () => {}, safeRoot,
} = {}) {
  const state = await inspect(path, safeRoot)
  await assertFence()
  await recoverTail(path, state, safeRoot)
  const opened = await openExisting(path, constants.O_RDONLY, safeRoot)
  if (opened.identity !== state.identity) { await opened.handle.close(); unsafe('event file changed during sync') }
  try {
    await opened.handle.sync()
    await syncDirectory(dirname(path))
    await afterFsync(record, { mode: 'existing' })
  } finally { await opened.handle.close() }
  return record
}

export async function appendDurableJsonl(path, record, {
  assertFence = async () => {}, afterAppend = async () => {}, afterFsync = async () => {}, safeRoot,
} = {}) {
  await mkdir(dirname(path), { recursive: true })
  const state = await inspect(path, safeRoot)
  await recoverTail(path, state, safeRoot)
  const { handle, created } = await openAppend(path, state, safeRoot)
  try {
    await assertFence()
    await handle.writeFile(`${JSON.stringify(record)}\n`, 'utf8')
    await afterAppend(record)
    await handle.sync()
    if (created) await syncDirectory(dirname(path))
    await afterFsync(record, { mode: 'append' })
  } finally {
    await handle.close()
  }
  return record
}
