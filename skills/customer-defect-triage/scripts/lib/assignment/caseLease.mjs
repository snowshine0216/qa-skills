import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { acquireIssueLease, recoverIssueLease, renewIssueLease } from './lease.mjs'
import { ISSUE, NOW, bad, ok } from './harness.mjs'

const dead = { now: () => NOW, isProcessAlive: () => false }
const owned = { now: () => NOW, isProcessAlive: (pid) => pid === 11 }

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
  const records = {
    'cmd-a': { commandId: 'cmd-a', issueKey: ISSUE, receipts: [{ kind: 'comment', phase: 'remote_write_started' }] },
  }
  const store = {
    get: (id) => records[id] ?? null,
    put: (record) => { records[record.commandId] = record; return record },
    all: () => Object.values(records),
  }
  await acquireIssueLease({ outputDir, issueKey: ISSUE, ownerId: 'a', pid: 99, commandId: 'cmd-a', deps: dead })
  try {
    await recoverIssueLease({
      outputDir, issueKey: ISSUE, ownerId: 'b', pid: 22, commandId: 'cmd-b',
      command: { commandId: 'cmd-b', receipts: [] },
      store,
      deps: dead,
    })
    return bad('dead')
  } catch {
    store.put({ commandId: 'cmd-a', issueKey: ISSUE, receipts: [] })
    const recovered = await recoverIssueLease({
      outputDir, issueKey: ISSUE, ownerId: 'b', pid: 22, commandId: 'cmd-b',
      command: { commandId: 'cmd-b', receipts: [] },
      store,
      deps: dead,
    })
    return recovered.pid === 22 ? ok('dead') : bad('dead')
  }
}
