import { promises as nativeFs } from 'node:fs'
import { hostname as localHostname } from 'node:os'
import { createOwnerLock } from './ownerLock.mjs'

const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
const defaultToken = () => `${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`
const isLocalProcessAlive = pid => { try { process.kill(pid, 0); return true } catch (error) { return error?.code !== 'ESRCH' } }

export const createFilesystemProjectionLock = ({ root, fs = nativeFs, now = () => new Date().toISOString(), hostname = localHostname(), pid = process.pid, isLocalProcessAlive: alive = isLocalProcessAlive, staleAfterMs, token = defaultToken, retryMs = 10, attempts = 1000 }) => {
  const path = `${root}/.campaign-projection.lock`
  const ownerLock = createOwnerLock({ fs: { ...nativeFs, ...fs }, path, now, hostname, pid, isLocalProcessAlive: alive, staleAfterMs, token })
  const acquire = async () => {
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      try { return await ownerLock.acquire() }
      catch (error) {
        if (error?.code !== 'EOWNERACTIVE') throw error
        await pause(retryMs)
      }
    }
    throw new Error('CAMPAIGN_PROJECTION_LOCK: timed out waiting for campaign-global lock')
  }
  const withLock = async work => {
    const owner = await acquire()
    try { return await work() } finally { await ownerLock.release(owner.token) }
  }
  return Object.freeze({ path, withLock, ownerLock })
}
