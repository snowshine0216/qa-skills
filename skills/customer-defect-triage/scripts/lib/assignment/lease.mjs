import { join } from 'node:path'
import { claimFenceToken } from '../journal/fence.mjs'
import { guardedPath, readText, withFsDeps, writeAtomicJson } from '../journal/io.mjs'
import { hasUnresolvedRemoteWrite } from './reconcile.mjs'

export const ASSIGNMENT_LEASE_SCHEMA = 'customer-defect-triage/assignment-lease/v1'

export const issueLeaseDir = (outputDir, issueKey) => join(outputDir, 'assignment', 'leases', issueKey)
export const issueLeasePath = (outputDir, issueKey) => join(issueLeaseDir(outputDir, issueKey), 'lease.json')

const nextToken = (lease) => String(Number(lease?.fenceToken ?? 0) + 1)

const buildLease = ({ issueKey, ownerId, pid, fenceToken, commandId, acquiredAt, startTime }) => ({
  schemaVersion: ASSIGNMENT_LEASE_SCHEMA,
  issueKey,
  ownerId,
  pid,
  fenceToken,
  commandId,
  acquiredAt,
  heartbeatAt: acquiredAt,
  startTime,
  released: false,
})

export const readIssueLease = async (outputDir, issueKey, deps) => {
  const text = await readText(guardedPath(outputDir, issueLeasePath(outputDir, issueKey)), deps)
  return text ? JSON.parse(text) : null
}

const writeLease = async (outputDir, issueKey, lease, deps) => {
  await deps.mkdir(issueLeaseDir(outputDir, issueKey), { recursive: true })
  return writeAtomicJson(issueLeasePath(outputDir, issueKey), lease, deps)
}

const isLiveOwner = (lease, deps) => Boolean(lease && !lease.released && deps.isProcessAlive(lease.pid))

export async function acquireIssueLease({ outputDir, issueKey, ownerId, pid, commandId, deps } = {}) {
  const io = withFsDeps(deps)
  const dir = issueLeaseDir(outputDir, issueKey)
  await io.mkdir(dir, { recursive: true })
  const existing = await readIssueLease(outputDir, issueKey, io)
  if (isLiveOwner(existing, io)) throw new Error('Issue assignment lease is held by a live owner')
  const fenceToken = await claimFenceToken({
    outputDir: dir, token: nextToken(existing), ownerId, pid, deps: io,
  })
  const acquiredAt = io.now()
  return writeLease(outputDir, issueKey, buildLease({
    issueKey, ownerId, pid, fenceToken, commandId, acquiredAt, startTime: deps?.startTime ?? acquiredAt,
  }), io)
}

export async function renewIssueLease({ outputDir, issueKey, fenceToken, pid, deps } = {}) {
  const io = withFsDeps(deps)
  const existing = await readIssueLease(outputDir, issueKey, io)
  if (!existing || existing.released || existing.fenceToken !== fenceToken || existing.pid !== pid) {
    throw new Error('Assignment fence token is stale')
  }
  return writeLease(outputDir, issueKey, { ...existing, heartbeatAt: io.now() }, io)
}

const ledgerFor = ({ command, store, commandId, existing }) =>
  command ?? store?.get(existing?.commandId) ?? store?.get(commandId) ?? null

export async function recoverIssueLease({
  outputDir, issueKey, ownerId, pid, commandId, command, store, deps,
} = {}) {
  const io = withFsDeps(deps)
  const existing = await readIssueLease(outputDir, issueKey, io)
  if (isLiveOwner(existing, io)) throw new Error('Issue assignment lease is held by a live owner')
  const ledger = ledgerFor({ command, store, commandId, existing })
  if (hasUnresolvedRemoteWrite(ledger) && ledger.commandId !== commandId) {
    throw new Error('Unresolved remote write requires read-only reconciliation')
  }
  return acquireIssueLease({ outputDir, issueKey, ownerId, pid, commandId, deps: io })
}

export async function releaseIssueLease({ outputDir, issueKey, fenceToken, deps } = {}) {
  const io = withFsDeps(deps)
  const existing = await readIssueLease(outputDir, issueKey, io)
  if (!existing || existing.released) return existing
  if (existing.fenceToken !== fenceToken) throw new Error('Assignment fence token is stale')
  return writeLease(outputDir, issueKey, { ...existing, released: true, ownerId: null, pid: null }, io)
}

export const assertIssueFence = async ({ outputDir, issueKey, fenceToken, deps } = {}) => {
  const lease = await readIssueLease(outputDir, issueKey, withFsDeps(deps))
  if (!lease || lease.released || lease.fenceToken !== fenceToken) {
    throw new Error('Assignment fence token is stale')
  }
  return lease
}

export const guardIssueWrite = async (command, deps) => {
  if (!deps?.outputDir || !deps?.fenceToken) throw new Error('Assignment fence token is stale')
  await assertIssueFence({
    outputDir: deps.outputDir, issueKey: command.issueKey, fenceToken: deps.fenceToken, deps,
  })
  return renewIssueLease({
    outputDir: deps.outputDir, issueKey: command.issueKey, fenceToken: deps.fenceToken,
    pid: deps.pid, deps,
  })
}

const takeIssueLease = async (command, deps, io) => {
  const existing = await readIssueLease(deps.outputDir, command.issueKey, io)
  if (isLiveOwner(existing, io)) {
    if (existing.pid === deps.pid && existing.commandId === command.commandId) return existing
    throw new Error('Issue assignment lease is held by a live owner')
  }
  if (existing && !existing.released) {
    return recoverIssueLease({
      outputDir: deps.outputDir, issueKey: command.issueKey, ownerId: deps.ownerId,
      pid: deps.pid, commandId: command.commandId, command, store: deps.store, deps: io,
    })
  }
  return acquireIssueLease({
    outputDir: deps.outputDir, issueKey: command.issueKey, ownerId: deps.ownerId,
    pid: deps.pid, commandId: command.commandId, deps: io,
  })
}

export const withIssueLease = async (command, deps, run) => {
  if (!deps?.outputDir) throw new Error('Assignment writes require an output directory')
  const io = withFsDeps({
    now: deps.now, isProcessAlive: deps.isProcessAlive, startTime: deps.startTime, ...deps,
  })
  const ownerId = deps.ownerId ?? 'assignment-writer'
  const pid = deps.pid ?? process.pid
  const scoped = { ...deps, ownerId, pid }
  let lease
  try {
    lease = deps.fenceToken
      ? await assertIssueFence({
        outputDir: deps.outputDir, issueKey: command.issueKey, fenceToken: deps.fenceToken, deps: io,
      })
      : await takeIssueLease(command, scoped, io)
    await renewIssueLease({
      outputDir: deps.outputDir, issueKey: command.issueKey, fenceToken: lease.fenceToken, pid, deps: io,
    })
    return await run({ ...scoped, fenceToken: lease.fenceToken })
  } finally {
    if (lease && !lease.released) {
      await releaseIssueLease({
        outputDir: deps.outputDir, issueKey: command.issueKey, fenceToken: lease.fenceToken, deps: io,
      }).catch(() => null)
    }
  }
}
