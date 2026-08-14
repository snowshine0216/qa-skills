import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { withFsDeps } from '../journal/io.mjs'
import { createAssignmentCommand, resumeAssignmentCommand } from './command.mjs'
import { FRESH, ISSUE, NOW, PCHEN, YAOLLI, bad, commandOf, depsFor, fake, issue, ok, projections, request } from './harness.mjs'
import { acquireIssueLease, readIssueLease, recoverIssueLease } from './lease.mjs'

const live = { now: () => NOW, isProcessAlive: () => true }
const dead = { now: () => NOW, isProcessAlive: () => false }
const pendingAssignee = { kind: 'assignee', accountId: YAOLLI, observedRevision: FRESH }

const waitForHeldLease = async (outputDir) => {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const lease = await readIssueLease(outputDir, ISSUE, withFsDeps(live))
    if (lease && !lease.released && lease.commandId === 'cmd-a') return lease
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error('timed out waiting for cmd-a lease')
}

export const serializePublicCase = async () => {
  const outputDir = await mkdtemp(join(tmpdir(), 'assign-case-serial-'))
  let release
  const holdAssignee = new Promise((resolve) => { release = resolve })
  const jiraA = fake({ reread: issue('jira-prior-assignee'), holdAssignee })
  const started = createAssignmentCommand(
    request({ commandId: 'cmd-a' }), projections(),
    { ...depsFor(jiraA), outputDir, pid: 11, ownerId: 'a', isProcessAlive: () => true },
  )
  const jiraB = fake({ reread: issue('jira-prior-assignee') })
  let secondFailed = false
  try {
    await waitForHeldLease(outputDir)
    try {
      await createAssignmentCommand(
        request({ commandId: 'cmd-b', selectedAccountId: PCHEN, overrideReason: 'capacity' }),
        projections(),
        { ...depsFor(jiraB), outputDir, pid: 22, ownerId: 'b', isProcessAlive: () => true },
      )
    } catch {
      secondFailed = true
    }
  } catch {
    secondFailed = false
  } finally {
    release()
    await started.catch(() => null)
  }
  const wrote = jiraB.writes.assignee + jiraB.writes.comment
  return secondFailed && wrote === 0 ? ok('serialize') : bad('serialize', {
    duplicateLogicalMovementCount: wrote > 0 ? 1 : 0,
  })
}

export const crashAfterCommentCase = async () => {
  const outputDir = await mkdtemp(join(tmpdir(), 'assign-case-crash-'))
  const store = new Map()
  const seed = commandOf({ receipts: [pendingAssignee] })
  store.set(seed.commandId, seed)
  const posted = fake({ reread: issue(YAOLLI, FRESH), comments: [], hidePostedComments: true })
  try {
    await resumeAssignmentCommand(seed, {
      ...depsFor(posted, store), outputDir, crashAfter: 'comment',
    })
  } catch {
    // crash between POST and persist
  }
  const retry = fake({ reread: issue(YAOLLI, FRESH), comments: [] })
  await resumeAssignmentCommand(store.get(seed.commandId) ?? seed, {
    ...depsFor(retry, store), outputDir,
  })
  const comments = posted.writes.comment + retry.writes.comment
  return comments <= 1 ? ok('crash') : bad('crash', { duplicateCommentWriteCount: comments - 1 })
}

export const staleFenceWriteCase = async () => {
  const outputDir = await mkdtemp(join(tmpdir(), 'assign-case-fence-'))
  const first = await acquireIssueLease({
    outputDir, issueKey: ISSUE, ownerId: 'a', pid: 11, commandId: 'cmd-a', deps: dead,
  })
  await recoverIssueLease({
    outputDir, issueKey: ISSUE, ownerId: 'b', pid: 22, commandId: 'cmd-b',
    command: commandOf({ commandId: 'cmd-b' }), deps: dead,
  })
  const jira = fake({ reread: issue(YAOLLI, FRESH), comments: [] })
  const seed = commandOf({ commandId: 'cmd-a', receipts: [pendingAssignee] })
  try {
    await resumeAssignmentCommand(seed, {
      ...depsFor(jira), outputDir, fenceToken: first.fenceToken, pid: 11,
      isProcessAlive: (pid) => pid === 22,
    })
  } catch {
    // stale or live-owner rejection
  }
  const writes = jira.writes.assignee + jira.writes.comment
  return writes === 0 ? ok('stale-fence') : bad('stale-fence', { staleFenceWriteCount: writes })
}

export const deadOwnerUnresolvedWriteCase = async () => {
  const outputDir = await mkdtemp(join(tmpdir(), 'assign-case-dead-write-'))
  const store = new Map()
  const seed = commandOf({ commandId: 'cmd-a', receipts: [pendingAssignee] })
  store.set(seed.commandId, seed)
  const posted = fake({ reread: issue(YAOLLI, FRESH), comments: [], hidePostedComments: true })
  try {
    await resumeAssignmentCommand(seed, {
      ...depsFor(posted, store), outputDir, crashAfter: 'comment', pid: 11, ownerId: 'a',
      isProcessAlive: (pid) => pid === 11,
    })
  } catch {
    // dead owner after comment POST, remote write still unresolved
  }
  const jiraB = fake({ reread: issue(YAOLLI, FRESH), comments: [] })
  let secondFailed = false
  try {
    await createAssignmentCommand(
      request({ commandId: 'cmd-b', selectedAccountId: PCHEN, overrideReason: 'capacity' }),
      projections(),
      { ...depsFor(jiraB, store), outputDir, pid: 22, ownerId: 'b', isProcessAlive: () => false },
    )
  } catch {
    secondFailed = true
  }
  const wrote = jiraB.writes.assignee + jiraB.writes.comment
  return secondFailed && wrote === 0
    ? ok('dead-unresolved')
    : bad('dead-unresolved', { duplicateCommentWriteCount: wrote > 0 ? 1 : 0 })
}
