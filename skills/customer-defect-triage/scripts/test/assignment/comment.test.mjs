import { describe, expect, it } from 'vitest'
import {
  ASSIGNMENT_MARKER, RECOVERY_MARKER, findValidMarker, normalizeOverrideReason, parseMarker,
} from '../../lib/assignment/comment.mjs'
import { resumeAssignmentCommand } from '../../lib/assignment/command.mjs'
import {
  COMMAND, FRESH_REV, PCHEN, SELECTED, SERVICE_ACCOUNT, YAOLLI, attachLease, createMemoryStore,
  fakeJira, markerComment,
} from './fixtures.mjs'

const assigned = {
  ...COMMAND,
  receipts: [{ kind: 'assignee', accountId: YAOLLI, observedRevision: FRESH_REV }],
}

const startedComment = (command) => (command.receipts ?? []).some(
  (row) => row.kind === 'comment' && row.phase === 'remote_write_started',
)

describe('assignment comment markers', () => {
  it('parses the audit JSON even when the human note contains braces', () => {
    const text = [
      ': the ticket is assigned to you by . Reason: Capacity; see {capacity}',
      'Assignment audit',
      JSON.stringify({
        marker: ASSIGNMENT_MARKER,
        commandId: COMMAND.commandId,
        payloadHash: COMMAND.payloadHash,
        selectedAccountId: COMMAND.selectedAccountId,
      }),
    ].join('\n')
    expect(parseMarker({ body: text })).toMatchObject({
      marker: ASSIGNMENT_MARKER,
      commandId: COMMAND.commandId,
      payloadHash: COMMAND.payloadHash,
    })
  })

  it('accepts only service-authored markers that match the durable payload', () => {
    const valid = markerComment()
    const found = findValidMarker({
      comments: [
        markerComment({ authorAccountId: 'someone-else' }),
        markerComment({ payloadHash: '0'.repeat(64) }),
        { id: 'lookalike', author: { accountId: SERVICE_ACCOUNT }, body: 'customer-defect-triage/assignment/v1' },
        valid,
      ],
      command: COMMAND,
      serviceAccountId: SERVICE_ACCOUNT,
    })
    expect(ASSIGNMENT_MARKER).toBe('customer-defect-triage/assignment/v1')
    expect(RECOVERY_MARKER).toBe('customer-defect-triage/assignment-recovery/v1')
    expect(found?.id).toBe(valid.id)
    expect(findValidMarker({
      comments: [markerComment({ schema: RECOVERY_MARKER, extra: { supersedesCommandId: COMMAND.commandId } })],
      command: COMMAND,
      serviceAccountId: SERVICE_ACCOUNT,
    })?.schema).toBe(RECOVERY_MARKER)
  })

  it('creates a comment at most once after searching every hydrated comment', async () => {
    const present = fakeJira({
      comments: [markerComment({ payloadHash: COMMAND.payloadHash })],
    })
    const first = await resumeAssignmentCommand(COMMAND, attachLease(present))
    expect(present.writes.comment).toBe(0)
    expect(first.completed).toBe(true)
    const missing = fakeJira({ comments: [] })
    const second = await resumeAssignmentCommand(assigned, attachLease(missing))
    expect(missing.writes.comment).toBe(1)
    expect(second.writes ?? missing.writes.comment).toBe(1)
  })

  it('persists remote_write_started before addComment and never creates twice after crash', async () => {
    const store = createMemoryStore({ [COMMAND.commandId]: assigned })
    const posted = fakeJira({ reread: SELECTED, comments: [], hidePostedComments: true })
    try {
      await resumeAssignmentCommand(assigned, attachLease({
        ...posted, store, crashAfter: 'comment',
      }))
    } catch {
      // crash between POST and persist is the intended seam
    }
    const ledger = store.get(COMMAND.commandId)
    expect(startedComment(ledger)).toBe(true)
    const retry = fakeJira({ reread: SELECTED, comments: [] })
    await resumeAssignmentCommand(ledger, attachLease({ ...retry, store }))
    expect(posted.writes.comment + retry.writes.comment).toBe(1)
  })

  it('does not create a second comment after a successful but unhydrated write', async () => {
    const store = createMemoryStore({ [COMMAND.commandId]: assigned })
    const firstJira = fakeJira({ reread: SELECTED, comments: [], hidePostedComments: true })
    const first = await resumeAssignmentCommand(assigned, attachLease({ ...firstJira, store }))
    expect(firstJira.writes.comment).toBe(1)
    expect(startedComment(store.get(COMMAND.commandId) ?? first)).toBe(true)
    const retry = fakeJira({ reread: SELECTED, comments: [] })
    await resumeAssignmentCommand(store.get(COMMAND.commandId) ?? first, attachLease({ ...retry, store }))
    expect(retry.writes.comment).toBe(0)
  })

  it('normalizes the conditional override enum', () => {
    expect(normalizeOverrideReason({
      selectedAccountId: YAOLLI, originAccountId: YAOLLI, overrideReason: null,
    })).toBeNull()
    expect(normalizeOverrideReason({
      selectedAccountId: PCHEN, originAccountId: YAOLLI, overrideReason: 'availability',
    })).toBe('availability')
    expect(() => normalizeOverrideReason({
      selectedAccountId: PCHEN, originAccountId: YAOLLI, overrideReason: null,
    })).toThrow(/override/i)
    expect(() => normalizeOverrideReason({
      selectedAccountId: YAOLLI, originAccountId: null, overrideReason: 'other',
    })).toThrow(/override/i)
    expect(() => normalizeOverrideReason({
      selectedAccountId: PCHEN, originAccountId: YAOLLI, overrideReason: 'not-a-reason',
    })).toThrow(/override/i)
  })
})
