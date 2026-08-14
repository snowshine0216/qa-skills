import { join } from 'node:path'
import { claimFenceToken } from '../journal/fence.mjs'
import { guardedPath, readText, withFsDeps, writeAtomicJson } from '../journal/io.mjs'

export const RUN_LEASE_SCHEMA = 'customer-defect-triage/run-lease/v1'
export const runLeasePath = (outputDir) => join(outputDir, 'run-lease.json')
export const runLeaseFenceDir = (outputDir) => join(outputDir, 'run-lock')

const nextToken = (lease) => String(Number(lease?.fenceToken ?? 0) + 1)

const buildLease = ({ ownerId, pid, fenceToken, acquiredAt }) => ({
  schemaVersion: RUN_LEASE_SCHEMA,
  ownerId,
  pid,
  fenceToken,
  acquiredAt,
  released: false,
})

export const readRunLease = async (outputDir, deps) => {
  const io = withFsDeps(deps)
  const text = await readText(guardedPath(outputDir, runLeasePath(outputDir)), io)
  return text ? JSON.parse(text) : null
}

const writeLease = async (outputDir, lease, deps) => {
  await deps.mkdir(outputDir, { recursive: true })
  return writeAtomicJson(runLeasePath(outputDir), lease, deps)
}

const isLiveOwner = (lease, deps) => Boolean(lease && !lease.released && deps.isProcessAlive(lease.pid))

export async function acquireRunLease({ outputDir, ownerId, pid, deps } = {}) {
  const io = withFsDeps(deps)
  await io.mkdir(outputDir, { recursive: true })
  const existing = await readRunLease(outputDir, io)
  if (isLiveOwner(existing, io)) {
    if (existing.ownerId === ownerId && existing.pid === pid) return existing
    throw new Error('Run lease is held by a live owner')
  }
  const fenceDir = runLeaseFenceDir(outputDir)
  await io.mkdir(fenceDir, { recursive: true })
  const fenceToken = await claimFenceToken({
    outputDir: fenceDir, token: nextToken(existing), ownerId, pid, deps: io,
  })
  return writeLease(outputDir, buildLease({
    ownerId, pid, fenceToken, acquiredAt: io.now(),
  }), io)
}

export async function releaseRunLease({ outputDir, fenceToken, deps } = {}) {
  const io = withFsDeps(deps)
  const existing = await readRunLease(outputDir, io)
  if (!existing || existing.released) return existing
  if (existing.fenceToken !== fenceToken) throw new Error('Run fence token is stale')
  return writeLease(outputDir, { ...existing, released: true, ownerId: null, pid: null }, io)
}
