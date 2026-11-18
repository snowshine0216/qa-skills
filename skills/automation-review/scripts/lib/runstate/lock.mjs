// Per-profile single flight on lib/processMutex.mjs. The mutex holds an SQLite
// write transaction for the whole run, so its owner row is not readable from a
// second process; a small holder file next to it names the holder instead.
import { readFile, rm, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { createProcessMutex } from '../../../../../lib/processMutex.mjs'

const lockName = (profile) => `automation-review-${profile}`
/** The holder file next to the profile lock (present while a run holds it). */
export const holderPath = (dir, profile) => join(dir, `.${lockName(profile)}.holder.json`)

const isBusy = (error) =>
  /is busy$/.test(error?.message ?? '') || (error?.code === 'ERR_SQLITE_ERROR' && /busy|locked/i.test(`${error.message} ${error.errstr}`))

const readHolder = async (dir, profile) => {
  try {
    return JSON.parse(await readFile(holderPath(dir, profile), 'utf8'))
  } catch {
    return null
  }
}

const writeHolder = async (dir, profile, holder) => {
  await mkdir(dir, { recursive: true })
  await writeFile(holderPath(dir, profile), `${JSON.stringify(holder)}\n`)
}

/**
 * Run `operation({ holder, setRunId })` under the profile lock.
 * @returns {{ held: false, value } | { held: true, holder }}
 */
export const withProfileLock = async (dir, profile, operation) => {
  const mutex = createProcessMutex(dir, lockName(profile), { lockAttempts: 1, retryMs: 1, busyLabel: `${lockName(profile)} lock` })
  try {
    const value = await mutex.run(async ({ owner }) => {
      const holder = { profile, pid: owner.pid, host: owner.host, acquiredAt: owner.acquired_at, runId: null }
      await writeHolder(dir, profile, holder)
      const setRunId = (runId) => writeHolder(dir, profile, { ...holder, runId })
      try {
        return await operation({ holder, setRunId })
      } finally {
        await rm(holderPath(dir, profile), { force: true })
      }
    })
    return { held: false, value }
  } catch (error) {
    if (!isBusy(error)) throw error
    return { held: true, holder: await readHolder(dir, profile) }
  }
}
