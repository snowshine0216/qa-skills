import { describe, expect, it } from 'vitest'
import { createAssignmentCommand, repairAssignmentComment, resumeAssignmentCommand } from '../../lib/assignment/command.mjs'
import { RECOVERY_MARKER } from '../../lib/assignment/comment.mjs'
import {
  COMMAND, FINGERPRINT, FRESH_REV, ISSUE_KEY, OLD, PCHEN, REV, SELECTED, YAOLLI, assignRequest,
  attachLease, baseDeps, fakeJira, hashPayload, loadedDirectory, markerComment, projectionsFor,
} from './fixtures.mjs'

describe('assignment partials and recovery', () => {
  it('retries a definitive comment failure without rewriting assignee', async () => {
    const jira = fakeJira({
      reread: SELECTED,
      addCommentError: Object.assign(new Error('comment rejected'), { status: 400, type: 'JIRA_API_ERROR' }),
    })
    const result = await resumeAssignmentCommand({
      ...COMMAND,
      receipts: [{ kind: 'assignee', accountId: YAOLLI, observedRevision: FRESH_REV }],
    }, attachLease(jira))
    expect(result.state).toBe('assigned_comment_pending')
    expect(result.completed).toBe(false)
    expect(jira.writes.assignee).toBe(0)
    const retry = fakeJira({ reread: SELECTED, comments: [] })
    const second = await resumeAssignmentCommand(result, attachLease(retry))
    expect(retry.writes.comment).toBe(1)
    expect(retry.writes.assignee).toBe(0)
  })

  it('forbids an automatic second comment write after an uncertain create', async () => {
    const uncertain = fakeJira({ reread: SELECTED, commentUncertain: true })
    const first = await resumeAssignmentCommand({
      ...COMMAND,
      receipts: [{ kind: 'assignee', accountId: YAOLLI, observedRevision: FRESH_REV }],
    }, attachLease(uncertain))
    expect(first.commentOutcome).toBe('outcome_uncertain')
    expect(first.completed).toBe(false)
    const retry = fakeJira({ reread: SELECTED, comments: [] })
    const second = await resumeAssignmentCommand(first, attachLease(retry))
    expect(retry.writes.comment).toBe(0)
    expect(second.completed).toBe(false)
  })

  it('becomes terminal-partial after two hydrations and one reconciliation interval', async () => {
    const started = {
      ...COMMAND,
      state: 'assigned_comment_pending',
      commentOutcome: 'outcome_uncertain',
      requestedAt: '2026-08-14T11:00:00.000Z',
      deadlineAt: '2026-08-14T11:30:00.000Z',
      hydrations: [{ at: '2026-08-14T11:31:00.000Z', complete: true, markerFound: false }],
      receipts: [{ kind: 'assignee', accountId: YAOLLI, observedRevision: FRESH_REV }],
      resumable: true,
    }
    const result = await resumeAssignmentCommand(started, attachLease({
      ...fakeJira({ reread: SELECTED, comments: [] }),
      now: () => '2026-08-14T11:32:30.000Z',
      reconciliationIntervalMs: 60_000,
    }))
    expect(result.state).toBe('assigned_comment_unconfirmed')
    expect(result.completed).toBe(false)
    expect(result.resumable).toBe(false)
    const retry = fakeJira({ reread: SELECTED, comments: [] })
    const blocked = await resumeAssignmentCommand(result, attachLease(retry))
    expect(retry.writes.comment).toBe(0)
    expect(blocked.state).toBe('assigned_comment_unconfirmed')
  })

  it('repairs with one linked recovery marker and cannot change assignee', async () => {
    const deps = baseDeps({
      jira: fakeJira({ reread: SELECTED, comments: [] }),
    })
    Object.assign(deps, deps.jira)
    const original = {
      ...COMMAND,
      commandId: 'cmd-repair-src',
      payloadHash: hashPayload(),
      state: 'assigned_comment_unconfirmed',
      resumable: false,
      commentOutcome: 'outcome_uncertain',
      currentAssignee: YAOLLI,
    }
    deps.store.put(original)
    const repaired = await repairAssignmentComment({
      commandId: original.commandId,
      recoveryCommandId: 'cmd-repair-1',
      operatorAccountId: PCHEN,
      directoryVersion: loadedDirectory().version,
    }, deps)
    expect(repaired.repairOperatorSnapshot.accountId).toBe(PCHEN)
    expect(repaired.repairOperatorSnapshot.accountId).not.toBe(original.operatorSnapshot.accountId)
    expect(deps.jira.writes.assignee).toBe(0)
    expect(deps.jira.writes.comment).toBe(1)
    expect(repaired.completed).toBe(true)
    expect(repaired.currentAssignee).toBe(YAOLLI)
    const recognized = await repairAssignmentComment({
      commandId: original.commandId,
      recoveryCommandId: 'cmd-repair-2',
      operatorAccountId: PCHEN,
      directoryVersion: loadedDirectory().version,
    }, {
      ...deps,
      store: deps.store,
      jira: fakeJira({
        reread: SELECTED,
        comments: [markerComment({ commandId: original.commandId, payloadHash: original.payloadHash })],
      }),
    })
    expect(recognized.completed).toBe(true)
    expect(recognized.jira?.writes?.comment ?? 0).toBe(0)
  })

  it('counts a late original plus recovery as one logical movement', async () => {
    const comments = [
      markerComment({
        id: 'recovery-1', schema: RECOVERY_MARKER, extra: { supersedesCommandId: COMMAND.commandId },
      }),
      markerComment({ id: 'late-original' }),
    ]
    const result = await resumeAssignmentCommand({
      ...COMMAND,
      state: 'assigned_comment_unconfirmed',
      resumable: false,
      receipts: [{ kind: 'assignee', accountId: YAOLLI, observedRevision: FRESH_REV }],
    }, attachLease(fakeJira({ reread: SELECTED, comments })))
    expect(result.completed).toBe(true)
    expect(result.health).toBe('late_original_after_recovery')
    expect(result.logicalMovementCount).toBe(1)
    expect(result.commentIds).toEqual(['recovery-1', 'late-original'])
  })

  it('reassignment keeps the origin proposal and uses a fresh revision', async () => {
    const deps = baseDeps({
      jira: fakeJira({
        reread: { key: ISSUE_KEY, fields: { assignee: { accountId: PCHEN }, updated: FRESH_REV } },
        comments: [markerComment({
          commandId: 'cmd-reassign',
          payloadHash: hashPayload({
            issueKey: ISSUE_KEY, actionKind: 'reassign', selectedAccountId: PCHEN,
            expectedSourceRevision: FRESH_REV, rosterPolicyVersion: COMMAND.rosterPolicyVersion,
            operatorAccountId: COMMAND.operatorSnapshot.accountId,
            directoryVersion: COMMAND.operatorSnapshot.directoryVersion,
            overrideReason: 'capacity', proposalDecisionFingerprint: null,
            priorCommandId: 'cmd-1', originProposalDecisionRef: FINGERPRINT,
          }),
        })],
      }),
    })
    Object.assign(deps, deps.jira)
    deps.store.put({
      ...COMMAND, commandId: 'cmd-1', state: 'completed', completed: true, currentAssignee: YAOLLI,
    })
    const reassigned = await createAssignmentCommand(assignRequest({
      commandId: 'cmd-reassign',
      actionKind: 'reassign',
      selectedAccountId: PCHEN,
      expectedSourceRevision: FRESH_REV,
      priorCommandId: 'cmd-1',
      originProposalDecisionRef: FINGERPRINT,
      overrideReason: 'capacity',
      proposalDecisionFingerprint: null,
    }), projectionsFor({ sourceRevision: FRESH_REV }), deps)
    expect(reassigned.actionKind).toBe('reassign')
    expect(reassigned.originProposalDecisionRef).toBe(FINGERPRINT)
    expect(reassigned.priorCommandId).toBe('cmd-1')
    expect(reassigned.expectedSourceRevision).toBe(FRESH_REV)
  })

  it('refuses repair when the selected assignee no longer matches', async () => {
    const deps = baseDeps({ jira: fakeJira({ reread: OLD, comments: [] }) })
    Object.assign(deps, deps.jira)
    deps.store.put({
      ...COMMAND, state: 'assigned_comment_unconfirmed', resumable: false, currentAssignee: YAOLLI,
    })
    await expect(repairAssignmentComment({
      commandId: COMMAND.commandId,
      recoveryCommandId: 'cmd-repair-mismatch',
      operatorAccountId: PCHEN,
      directoryVersion: loadedDirectory().version,
    }, deps)).rejects.toThrow(/assignee|payload|match/i)
    expect(deps.jira.writes.comment).toBe(0)
  })

  it('treats an uncertain recovery write as terminal and refuses a second create', async () => {
    const deps = baseDeps({ jira: fakeJira({ reread: SELECTED, comments: [], commentUncertain: true }) })
    Object.assign(deps, deps.jira)
    const original = {
      ...COMMAND,
      commandId: 'cmd-repair-uncertain',
      payloadHash: hashPayload(),
      state: 'assigned_comment_unconfirmed',
      resumable: false,
      commentOutcome: 'outcome_uncertain',
      currentAssignee: YAOLLI,
    }
    deps.store.put(original)
    const first = await repairAssignmentComment({
      commandId: original.commandId,
      recoveryCommandId: 'cmd-repair-u1',
      operatorAccountId: PCHEN,
      directoryVersion: loadedDirectory().version,
    }, deps)
    expect(first.recoveryOutcome).toBe('outcome_uncertain')
    expect(first.resumable).toBe(false)
    expect(first.completed).toBe(false)
    expect(deps.jira.writes.comment).toBe(1)
    expect((first.receipts ?? []).some((row) => row.kind === 'recovery' && row.phase === 'remote_write_started')).toBe(true)
    const retry = fakeJira({ reread: SELECTED, comments: [] })
    const second = await repairAssignmentComment({
      commandId: original.commandId,
      recoveryCommandId: 'cmd-repair-u2',
      operatorAccountId: PCHEN,
      directoryVersion: loadedDirectory().version,
    }, { ...deps, ...retry, jira: retry })
    expect(retry.writes.comment).toBe(0)
    expect(second.recoveryOutcome).toBe('outcome_uncertain')
    expect(second.completed).toBe(false)
  })
})
