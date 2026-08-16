import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createAssignmentCommand, resumeAssignmentCommand } from '../../lib/assignment/command.mjs'
import { hasUnresolvedRemoteWrite } from '../../lib/assignment/reconcile.mjs'
import {
  COMMAND, FRESH_REV, ISSUE_KEY, OLD, OLD_ASSIGNEE, REV, SELECTED, YAOLLI, assignRequest, attachLease,
  baseDeps, fakeJira, hashPayload, markerComment, projectionsFor,
} from './fixtures.mjs'

describe('assignment reconciliation', () => {
  it('does not report success from HTTP acceptance before Jira reread', async () => {
    const result = await resumeAssignmentCommand(COMMAND, attachLease(fakeJira({ putStatus: 204, reread: OLD })))
    expect(result.state).toBe('assignment_reconciliation_required')
    expect(result.completed).toBe(false)
    expect(result.currentAssignee).toBeNull()
    expect(result.assignmentCommand.selectedAccountId).toBe(YAOLLI)
  })

  it('completes only after reread confirms assignee and a valid marker', async () => {
    const comments = [markerComment({ payloadHash: COMMAND.payloadHash })]
    const accepted = await resumeAssignmentCommand(COMMAND, attachLease(fakeJira({
      putStatus: 204, reread: SELECTED, comments,
    })))
    expect(accepted.completed).toBe(true)
    expect(accepted.state).toBe('completed')
    expect(accepted.currentAssignee).toBe(YAOLLI)
    const httpOnly = await resumeAssignmentCommand(COMMAND, attachLease(fakeJira({
      putStatus: 200, reread: OLD, comments,
    })))
    expect(httpOnly.completed).toBe(false)
    expect(httpOnly.state).toBe('assignment_reconciliation_required')
  })

  it('sets assignee idempotently and skips a second write when already selected', async () => {
    const jira = fakeJira({
      reread: SELECTED,
      comments: [markerComment({ payloadHash: COMMAND.payloadHash })],
    })
    const result = await resumeAssignmentCommand(COMMAND, attachLease(jira))
    expect(result.completed).toBe(true)
    expect(jira.writes.assignee).toBe(0)
    expect(jira.writes.comment).toBe(0)
  })

  it('rejects an unrelated stale source revision before the first mutation', async () => {
    const jira = fakeJira({
      reread: { key: ISSUE_KEY, fields: { assignee: { accountId: OLD_ASSIGNEE }, updated: FRESH_REV } },
    })
    const result = await resumeAssignmentCommand(COMMAND, attachLease(jira))
    expect(result.status).toBe(409)
    expect(result.completed).toBe(false)
    expect(jira.writes.assignee).toBe(0)
    expect(jira.writes.comment).toBe(0)
  })

  it('does not treat this command\'s own later revision as stale', async () => {
    const comments = [markerComment({ payloadHash: COMMAND.payloadHash })]
    const started = {
      ...COMMAND,
      state: 'assigned_comment_pending',
      receipts: [{ kind: 'assignee', observedRevision: FRESH_REV, accountId: YAOLLI }],
    }
    const result = await resumeAssignmentCommand(started, attachLease(fakeJira({
      reread: SELECTED, comments,
    })))
    expect(result.status).not.toBe(409)
    expect(result.completed).toBe(true)
    expect(result.currentAssignee).toBe(YAOLLI)
  })

  it('flushes the command ledger before each remote write', async () => {
    const jira = fakeJira({ reread: OLD })
    await resumeAssignmentCommand(COMMAND, attachLease(jira))
    expect(jira.flushCount).toBeGreaterThan(0)
    expect(jira.writes.flushedBeforeAssignee).toBeGreaterThan(0)
    expect(jira.writes.flushedBeforeAssignee).toBeLessThanOrEqual(jira.flushCount)
  })

  it('persists a review bundle after an accepted reread-confirmed assignment', async () => {
    const outputRoot = await mkdtemp(join(tmpdir(), 'assign-evidence-'))
    const deps = baseDeps({
      outputRoot,
      jira: fakeJira({
        reread: SELECTED,
        comments: [markerComment({ commandId: 'cmd-1', payloadHash: hashPayload() })],
      }),
    })
    Object.assign(deps, deps.jira)
    const result = await createAssignmentCommand(assignRequest(), projectionsFor(), deps)
    expect(result.completed).toBe(true)
    const { readFile } = await import('node:fs/promises')
    const dir = join(outputRoot, 'gates/stage-6/eyeball/E1/assignment-evidence', result.commandId)
    const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'))
    const receipts = JSON.parse(await readFile(join(dir, 'receipts.json'), 'utf8'))
    expect(manifest.commandId).toBe(result.commandId)
    expect(manifest.payloadHash).toBe(result.payloadHash)
    expect(receipts).toEqual(expect.any(Object))
    await expect(readFile(join(dir, 'jira-before.json'), 'utf8')).resolves.toEqual(expect.any(String))
    await expect(readFile(join(dir, 'jira-after.json'), 'utf8')).resolves.toEqual(expect.any(String))
    await expect(readFile(join(dir, 'assignment-confirmed.png'), 'utf8')).rejects.toThrow()
  })

  it('exposes pending selection separately from reread-confirmed currentAssignee', async () => {
    const pending = await resumeAssignmentCommand(COMMAND, attachLease(fakeJira({ putStatus: 204, reread: OLD })))
    expect(pending.assignmentCommand.selectedAccountId).toBe(YAOLLI)
    expect(pending.currentAssignee).toBeNull()
    expect(pending.completed).toBe(false)
  })

  it('retries setAssignee after timeout or 5xx when the selected account is still absent', async () => {
    const timedOut = fakeJira({ assigneeUncertain: true, reread: OLD })
    const first = await resumeAssignmentCommand(COMMAND, attachLease(timedOut))
    expect(timedOut.writes.assignee).toBe(1)
    expect(first.receipts.some((row) => row.kind === 'assignee' && row.outcome === 'outcome_uncertain')).toBe(true)
    expect(first.completed).toBe(false)
    const serverError = fakeJira({ putStatus: 503, reread: OLD })
    const second = await resumeAssignmentCommand(first, attachLease(serverError))
    expect(serverError.writes.assignee).toBe(1)
    expect(second.receipts.some((row) => row.kind === 'assignee' && row.status === 503)).toBe(true)
    const accepted = fakeJira({ putStatus: 204, reread: OLD })
    const third = await resumeAssignmentCommand(second, attachLease(accepted))
    expect(accepted.writes.assignee).toBe(1)
    expect(third.completed).toBe(false)
    expect(third.state).toBe('assignment_reconciliation_required')
  })

  it('treats comment and recovery outcome_uncertain as unresolved remote writes', () => {
    expect(hasUnresolvedRemoteWrite({
      receipts: [{ kind: 'comment', accepted: false, outcome: 'outcome_uncertain' }],
    })).toBe(true)
    expect(hasUnresolvedRemoteWrite({
      receipts: [
        { kind: 'recovery', phase: 'remote_write_started' },
        { kind: 'recovery', accepted: false, outcome: 'outcome_uncertain' },
      ],
    })).toBe(true)
    expect(hasUnresolvedRemoteWrite({
      commentOutcome: 'outcome_uncertain',
      receipts: [{ kind: 'comment', phase: 'remote_write_started' }],
    })).toBe(true)
    expect(hasUnresolvedRemoteWrite({
      completed: true,
      commentOutcome: 'outcome_uncertain',
      receipts: [{ kind: 'comment', accepted: true }],
    })).toBe(false)
  })
})
