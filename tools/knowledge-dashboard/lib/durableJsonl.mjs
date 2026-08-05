import { mkdir, open, readFile } from 'node:fs/promises'
import { dirname } from 'node:path'

const readBytes = async path => {
  try { return await readFile(path) } catch (error) {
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

const inspect = async path => parseCommitted(await readBytes(path))

const syncDirectory = async path => {
  const handle = await open(path, 'r')
  try { await handle.sync() } finally { await handle.close() }
}

const recoverTail = async (path, state) => {
  if (!state.hasIncompleteTail) return
  const handle = await open(path, 'r+')
  try { await handle.truncate(state.committedBytes); await handle.sync() } finally { await handle.close() }
}

const openAppend = async path => {
  try { return { handle: await open(path, 'ax', 0o600), created: true } } catch (error) {
    if (error.code !== 'EEXIST') throw error
    return { handle: await open(path, 'a'), created: false }
  }
}

export async function readDurableJsonl(path) {
  return (await inspect(path)).records
}

export async function syncExistingDurableJsonl(path, record, {
  assertFence = async () => {}, afterFsync = async () => {},
} = {}) {
  const state = await inspect(path)
  await assertFence()
  await recoverTail(path, state)
  const handle = await open(path, 'r')
  try {
    await handle.sync()
    await syncDirectory(dirname(path))
    await afterFsync(record, { mode: 'existing' })
  } finally { await handle.close() }
  return record
}

export async function appendDurableJsonl(path, record, {
  assertFence = async () => {}, afterAppend = async () => {}, afterFsync = async () => {},
} = {}) {
  await mkdir(dirname(path), { recursive: true })
  const state = await inspect(path)
  await recoverTail(path, state)
  const { handle, created } = await openAppend(path)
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
