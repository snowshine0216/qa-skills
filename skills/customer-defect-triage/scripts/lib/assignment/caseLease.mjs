import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { acquireIssueLease, assertIssueFence, recoverIssueLease, renewIssueLease } from './lease.mjs'
import { ISSUE, NOW, bad, ok } from './harness.mjs'

const live = { now: () => NOW, isProcessAlive: () => true }
const dead = { now: () => NOW, isProcessAlive: () => false }
const owned = { now: () => NOW, isProcessAlive: (pid) => pid === 11 }

export const serializeCase = async () => {
  const outputDir = await mkdtemp(join(tmpdir(), 'assign-case-serial-'))
  await acquireIssueLease({ outputDir, issueKey: ISSUE, ownerId: 'a', pid: 11, commandId: 'cmd-a', deps: live })
  try {
    await acquireIssueLease({ outputDir, issueKey: ISSUE, ownerId: 'b', pid: 22, commandId: 'cmd-b', deps: live })
    return bad('serialize')
  } catch {
    return ok('serialize')
  }
}

export const liveLeaseCase = async () => {
  const outputDir = await mkdtemp(join(tmpdir(), 'assign-case-live-'))
  const first = await acquireIssueLease({
    outputDir, issueKey: ISSUE, ownerId: 'a', pid: 11, commandId: 'cmd-a', deps: owned,
  })
  await renewIssueLease({
    outputDir, issueKey: ISSUE, fenceToken: first.fenceToken, pid: 11,
    deps: { now: () => '2026-08-14T13:00:00.000Z', isProcessAlive: (pid) => pid === 11 },
  })
  try {
    await recoverIssueLease({
      outputDir, issueKey: ISSUE, ownerId: 'b', pid: 22, commandId: 'cmd-b',
      deps: { now: () => '2026-08-14T13:00:00.000Z', isProcessAlive: (pid) => pid === 11 },
    })
    return bad('live')
  } catch {
    return ok('live')
  }
}

export const deadLeaseCase = async () => {
  const outputDir = await mkdtemp(join(tmpdir(), 'assign-case-dead-'))
  await acquireIssueLease({ outputDir, issueKey: ISSUE, ownerId: 'a', pid: 99, commandId: 'cmd-a', deps: dead })
  try {
    await recoverIssueLease({
      outputDir, issueKey: ISSUE, ownerId: 'b', pid: 22, commandId: 'cmd-b',
      hasUnresolvedRemoteWrite: true, deps: dead,
    })
  } catch {
    const recovered = await recoverIssueLease({
      outputDir, issueKey: ISSUE, ownerId: 'b', pid: 22, commandId: 'cmd-b', deps: dead,
    })
    return recovered.pid === 22 ? ok('dead') : bad('dead')
  }
  return bad('dead')
}

export const staleFenceCase = async () => {
  const outputDir = await mkdtemp(join(tmpdir(), 'assign-case-fence-'))
  const first = await acquireIssueLease({
    outputDir, issueKey: ISSUE, ownerId: 'a', pid: 11, commandId: 'cmd-a', deps: dead,
  })
  await recoverIssueLease({
    outputDir, issueKey: ISSUE, ownerId: 'b', pid: 22, commandId: 'cmd-b', deps: dead,
  })
  try {
    await assertIssueFence({ outputDir, issueKey: ISSUE, fenceToken: first.fenceToken, deps: { now: () => NOW } })
    return bad('stale-fence', { staleFenceWriteCount: 1 })
  } catch {
    return ok('stale-fence')
  }
}
