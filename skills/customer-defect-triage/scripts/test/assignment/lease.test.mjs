import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createAssignmentCommand, resumeAssignmentCommand } from '../../lib/assignment/command.mjs'
import {
  acquireIssueLease, assertIssueFence, recoverIssueLease, releaseIssueLease, renewIssueLease,
} from '../../lib/assignment/lease.mjs'
import {
  COMMAND, ISSUE_KEY, SELECTED, YAOLLI, assignRequest, baseDeps, createMemoryStore, fakeJira,
  markerComment, projectionsFor,
} from './fixtures.mjs'

const now = () => '2026-08-14T12:00:00.000Z'
const later = () => '2026-08-14T13:00:00.000Z'
const fsDeps = (overrides = {}) => ({
  now, isProcessAlive: (pid) => pid === 11, ...overrides,
})

describe('per-issue assignment lease', () => {
  it('serializes different command ids on one exclusive issue lease', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'assign-lease-serial-'))
    const first = await acquireIssueLease({
      outputDir, issueKey: ISSUE_KEY, ownerId: 'writer-a', pid: 11, commandId: 'cmd-a',
      deps: fsDeps(),
    })
    await expect(acquireIssueLease({
      outputDir, issueKey: ISSUE_KEY, ownerId: 'writer-b', pid: 22, commandId: 'cmd-b',
      deps: fsDeps({ isProcessAlive: () => true }),
    })).rejects.toThrow(/live/i)
    expect(first.fenceToken).toEqual(expect.any(String))
    expect(first.commandId).toBe('cmd-a')
    expect(first.heartbeatAt).toBe(now())
  })

  it('renews a live heartbeat and never yields to wall-clock expiry', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'assign-lease-heart-'))
    const first = await acquireIssueLease({
      outputDir, issueKey: ISSUE_KEY, ownerId: 'writer-a', pid: 11, commandId: 'cmd-a',
      deps: fsDeps(),
    })
    const renewed = await renewIssueLease({
      outputDir, issueKey: ISSUE_KEY, fenceToken: first.fenceToken, pid: 11,
      deps: fsDeps({ now: later }),
    })
    expect(renewed.heartbeatAt).toBe(later())
    await expect(recoverIssueLease({
      outputDir, issueKey: ISSUE_KEY, ownerId: 'writer-b', pid: 22, commandId: 'cmd-b',
      deps: fsDeps({ now: later, isProcessAlive: (pid) => pid === 11 }),
    })).rejects.toThrow(/live/i)
  })

  it('lets a dead process yield only when no unresolved remote write remains', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'assign-lease-dead-'))
    const first = await acquireIssueLease({
      outputDir, issueKey: ISSUE_KEY, ownerId: 'writer-a', pid: 99, commandId: 'cmd-a',
      deps: fsDeps({ isProcessAlive: () => false }),
    })
    await expect(recoverIssueLease({
      outputDir, issueKey: ISSUE_KEY, ownerId: 'writer-b', pid: 22, commandId: 'cmd-b',
      command: {
        commandId: 'cmd-a',
        receipts: [{ kind: 'comment', phase: 'remote_write_started' }],
      },
      deps: fsDeps({ isProcessAlive: () => false }),
    })).rejects.toThrow(/unresolved|read-only|reconcil/i)
    const recovered = await recoverIssueLease({
      outputDir, issueKey: ISSUE_KEY, ownerId: 'writer-b', pid: 22, commandId: 'cmd-b',
      command: { commandId: 'cmd-a', receipts: [] },
      deps: fsDeps({ isProcessAlive: () => false }),
    })
    expect(recovered.fenceToken).not.toBe(first.fenceToken)
    expect(recovered.pid).toBe(22)
    await expect(assertIssueFence({
      outputDir, issueKey: ISSUE_KEY, fenceToken: first.fenceToken, deps: fsDeps(),
    })).rejects.toThrow(/stale/i)
  })

  it('rejects a stale fence before a write and after release', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'assign-lease-fence-'))
    const first = await acquireIssueLease({
      outputDir, issueKey: ISSUE_KEY, ownerId: 'writer-a', pid: 11, commandId: 'cmd-a',
      deps: fsDeps({ isProcessAlive: () => false }),
    })
    await recoverIssueLease({
      outputDir, issueKey: ISSUE_KEY, ownerId: 'writer-b', pid: 22, commandId: 'cmd-b',
      deps: fsDeps({ isProcessAlive: () => false }),
    })
    await expect(assertIssueFence({
      outputDir, issueKey: ISSUE_KEY, fenceToken: first.fenceToken, deps: fsDeps(),
    })).rejects.toThrow(/stale/i)
    const released = await releaseIssueLease({
      outputDir, issueKey: ISSUE_KEY, fenceToken: String(Number(first.fenceToken) + 1),
      deps: fsDeps({ isProcessAlive: (pid) => pid === 22 }),
    })
    expect(released.released).toBe(true)
    const lease = JSON.parse(await readFile(join(outputDir, 'assignment', 'leases', ISSUE_KEY, 'lease.json'), 'utf8'))
    expect(lease.schemaVersion).toBe('customer-defect-triage/assignment-lease/v1')
    await mkdir(join(outputDir, 'assignment', 'leases', ISSUE_KEY), { recursive: true })
    await writeFile(join(outputDir, 'assignment', 'leases', ISSUE_KEY, 'lease.json'), `${JSON.stringify(lease)}\n`)
  })

  it('takes the per-issue lease on create and resume, then releases it', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'assign-lease-public-'))
    const deps = baseDeps({
      outputDir,
      jira: fakeJira({
        reread: SELECTED,
        comments: [markerComment({ commandId: 'cmd-1' })],
      }),
    })
    Object.assign(deps, deps.jira)
    const created = await createAssignmentCommand(assignRequest(), projectionsFor(), deps)
    const leasePath = join(outputDir, 'assignment', 'leases', ISSUE_KEY, 'lease.json')
    const afterCreate = JSON.parse(await readFile(leasePath, 'utf8'))
    expect(afterCreate.schemaVersion).toBe('customer-defect-triage/assignment-lease/v1')
    expect(afterCreate.released).toBe(true)
    expect(created.completed).toBe(true)
    await resumeAssignmentCommand(created, deps)
    const afterResume = JSON.parse(await readFile(leasePath, 'utf8'))
    expect(afterResume.released).toBe(true)
  })

  it('refuses a stale fence on the public write path', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'assign-lease-stale-write-'))
    const first = await acquireIssueLease({
      outputDir, issueKey: ISSUE_KEY, ownerId: 'writer-a', pid: 11, commandId: 'cmd-a',
      deps: fsDeps({ isProcessAlive: () => false }),
    })
    await recoverIssueLease({
      outputDir, issueKey: ISSUE_KEY, ownerId: 'writer-b', pid: 22, commandId: 'cmd-b',
      command: { commandId: 'cmd-b', receipts: [] },
      deps: fsDeps({ isProcessAlive: () => false }),
    })
    const jira = fakeJira({ reread: SELECTED, comments: [] })
    const store = createMemoryStore({
      [COMMAND.commandId]: {
        ...COMMAND,
        receipts: [{ kind: 'assignee', accountId: YAOLLI, observedRevision: COMMAND.expectedSourceRevision }],
      },
    })
    await expect(resumeAssignmentCommand(store.get(COMMAND.commandId), {
      ...jira, store, outputDir, fenceToken: first.fenceToken, pid: 11,
      isProcessAlive: (pid) => pid === 22,
    })).rejects.toThrow(/stale|live|lease/i)
    expect(jira.writes.assignee).toBe(0)
    expect(jira.writes.comment).toBe(0)
  })
})
