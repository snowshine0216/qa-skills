import { mkdir, readdir, readFile, rename, rm, rmdir, unlink, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'

const busy = () => Object.assign(new Error('Hour publication is held by a live owner'),
  { code: 'HOUR_PUBLICATION_BUSY' })
const alive = (pid) => {
  if (!Number.isSafeInteger(pid) || pid <= 0) return true
  try { process.kill(pid, 0); return true }
  catch (error) { return error.code !== 'ESRCH' }
}

async function unlinkIfPresent(path, fs) {
  try { await fs.unlink(path) }
  catch (error) { if (error.code !== 'ENOENT') throw error }
}

async function ownerPid(lock, name, fs) {
  const marker = /^owner-(\d+)-[a-f0-9-]+\.json$/.exec(name)
    ?? /^owner\.json\.(\d+)\.tmp$/.exec(name)
  if (marker) return Number(marker[1])
  if (name !== 'owner.json') throw busy()
  try { return JSON.parse(await fs.readFile(join(lock, name), 'utf8')).pid }
  catch (error) { if (error.code === 'ENOENT') return null; throw busy() }
}

async function recoverAbandoned(lock, fs) {
  let names
  try { names = await fs.readdir(lock) }
  catch (error) { if (error.code === 'ENOENT') return; throw error }
  for (const name of names) {
    const pid = await ownerPid(lock, name, fs)
    if (pid !== null && alive(pid)) throw busy()
  }
  // Delete only observed abandoned markers. A successor has a unique marker;
  // rename cannot replace its nonempty directory, even with simultaneous recovery.
  for (const name of names) await unlinkIfPresent(join(lock, name), fs)
}

async function claim(prepared, lock, fs) {
  for (;;) {
    try { await fs.rename(prepared, lock); return }
    catch (error) {
      if (!['EEXIST', 'ENOTEMPTY'].includes(error.code)) throw error
      await recoverAbandoned(lock, fs)
    }
  }
}

export async function acquireHourLock(root, io = {}) {
  const fs = { mkdir, readdir, readFile, rename, rm, rmdir, unlink, writeFile, ...io }
  await fs.mkdir(root, { recursive: true })
  const token = `${process.pid}-${randomUUID()}`
  const prepared = join(root, `claim-${token}`)
  const lock = join(root, 'lock')
  const marker = `owner-${token}.json`
  try {
    await fs.mkdir(prepared)
    await fs.writeFile(join(prepared, marker), `${JSON.stringify({ pid: process.pid })}\n`)
    await claim(prepared, lock, fs)
    return async () => {
      await unlinkIfPresent(join(lock, marker), fs)
      try { await fs.rmdir(lock) }
      catch (error) { if (!['ENOENT', 'EEXIST', 'ENOTEMPTY'].includes(error.code)) throw error }
    }
  } finally { await fs.rm(prepared, { recursive: true, force: true }) }
}
