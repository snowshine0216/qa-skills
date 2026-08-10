import { promises as nativeFs } from 'node:fs'
import { hostname as localHostname } from 'node:os'
import { createOwnerLock } from './ownerLock.mjs'

const defaultToken = () => `${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`
const isLocalProcessAlive = pid => { try { process.kill(pid, 0); return true } catch (error) { return error?.code !== 'ESRCH' } }
const ownerState = (owner, now, staleAfterMs) => Object.freeze({ owner: owner ?? null, stale: Number.isFinite(Date.parse(owner?.acquired_at)) && Date.parse(now()) - Date.parse(owner.acquired_at) > staleAfterMs })
const withFallbacks = fs => ({ ...nativeFs, ...fs })

export const createLease = ({ fs, path, now, hostname = localHostname(), pid = process.pid, isLocalProcessAlive: alive = isLocalProcessAlive, staleAfterMs = 300000, token = defaultToken, terminalEventExists = async () => false }) => {
  const ownerFs = withFallbacks(fs)
  const ownerLock = createOwnerLock({ fs: ownerFs, path, now, hostname, pid, isLocalProcessAlive: alive, staleAfterMs, token })
  let acquiredToken
  const inspect = ownerLock.inspect
  const acquire = async identity => {
    const acquired = await ownerLock.acquire()
    acquiredToken = acquired.token
    return Object.freeze({ ...acquired, identity })
  }
  const release = async ownerToken => {
    if (!await terminalEventExists()) throw new Error('CAMPAIGN_LEASE: terminal event must be appended before release')
    return ownerLock.release(ownerToken ?? acquiredToken)
  }
  const abort = ownerToken => ownerLock.release(ownerToken ?? acquiredToken)
  return Object.freeze({ acquire, release, abort, inspect, ownerState: owner => ownerState(owner, now, staleAfterMs) })
}
