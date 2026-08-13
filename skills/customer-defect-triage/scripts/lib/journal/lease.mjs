import { join } from 'node:path'
import { guardedPath, readText, withFsDeps, writeAtomicJson } from './io.mjs'

export const PROJECTION_LEASE_SCHEMA = 'customer-defect-triage/projection-lease/v1'

export const leasePath = (outputDir) => join(outputDir, 'lease.json')

const nextToken = (lease) => String(Number(lease?.fenceToken ?? 0) + 1)

const buildLease = ({ ownerId, pid, fenceToken, acquiredAt }) => ({
  schemaVersion: PROJECTION_LEASE_SCHEMA,
  ownerId,
  pid,
  fenceToken,
  acquiredAt,
  released: false,
})

export const readProjectionLease = async (outputDir, deps) => {
  const path = guardedPath(outputDir, leasePath(outputDir))
  const text = await readText(path, deps)
  return text ? JSON.parse(text) : null
}

const writeLease = async (outputDir, lease, deps) => {
  await deps.mkdir(outputDir, { recursive: true })
  return writeAtomicJson(leasePath(outputDir), lease, deps)
}

const isLiveOwner = (lease, deps) => Boolean(lease && !lease.released && deps.isProcessAlive(lease.pid))

export async function acquireProjectionLease({ outputDir, ownerId, pid, deps } = {}) {
  const io = withFsDeps(deps)
  const existing = await readProjectionLease(outputDir, io)
  if (isLiveOwner(existing, io)) throw new Error('Projection lease is held by a live owner')
  if (existing && !existing.released) throw new Error('Projection lease requires recovery')
  return writeLease(outputDir, buildLease({
    ownerId, pid, fenceToken: nextToken(existing), acquiredAt: io.now(),
  }), io)
}

export async function recoverProjectionLease({ outputDir, ownerId, pid, deps } = {}) {
  const io = withFsDeps(deps)
  const existing = await readProjectionLease(outputDir, io)
  if (!existing || existing.released) {
    return acquireProjectionLease({ outputDir, ownerId, pid, deps: io })
  }
  if (isLiveOwner(existing, io)) throw new Error('Projection lease is held by a live owner')
  return writeLease(outputDir, buildLease({
    ownerId, pid, fenceToken: nextToken(existing), acquiredAt: io.now(),
  }), io)
}

export async function releaseProjectionLease({ outputDir, fenceToken, deps } = {}) {
  const io = withFsDeps(deps)
  const existing = await readProjectionLease(outputDir, io)
  if (!existing || existing.released) return existing
  if (existing.fenceToken !== fenceToken) throw new Error('Projection fence token is stale')
  return writeLease(outputDir, { ...existing, released: true, ownerId: null, pid: null }, io)
}

export const assertCurrentFence = async (outputDir, fenceToken, deps) => {
  const lease = await readProjectionLease(outputDir, deps)
  if (!lease || lease.released || lease.fenceToken !== fenceToken) {
    throw new Error('Projection fence token is stale')
  }
  return lease
}

export async function holdProjectionLease({ outputDir, ownerId, pid, fenceToken, deps } = {}) {
  const io = withFsDeps(deps)
  if (fenceToken) return assertCurrentFence(outputDir, fenceToken, io)
  const existing = await readProjectionLease(outputDir, io)
  if (!existing || existing.released) {
    return acquireProjectionLease({ outputDir, ownerId, pid, deps: io })
  }
  if (isLiveOwner(existing, io) && (existing.ownerId !== ownerId || existing.pid !== pid)) {
    throw new Error('Projection lease is held by a live owner')
  }
  if (isLiveOwner(existing, io)) return existing
  return recoverProjectionLease({ outputDir, ownerId, pid, deps: io })
}
