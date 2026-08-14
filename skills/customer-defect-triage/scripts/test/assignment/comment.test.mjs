import { describe, expect, it } from 'vitest'
import {
  ASSIGNMENT_MARKER, RECOVERY_MARKER, findValidMarker, normalizeOverrideReason,
} from '../../lib/assignment/comment.mjs'
import { resumeAssignmentCommand } from '../../lib/assignment/command.mjs'
import {
  COMMAND, PCHEN, SERVICE_ACCOUNT, YAOLLI, fakeJira, markerComment,
} from './fixtures.mjs'

describe('assignment comment markers', () => {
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
    const first = await resumeAssignmentCommand(COMMAND, present)
    expect(present.writes.comment).toBe(0)
    expect(first.completed).toBe(true)
    const missing = fakeJira({ comments: [] })
    const second = await resumeAssignmentCommand({
      ...COMMAND,
      receipts: [{ kind: 'assignee', accountId: YAOLLI, observedRevision: COMMAND.expectedSourceRevision }],
    }, missing)
    expect(missing.writes.comment).toBe(1)
    expect(second.writes ?? missing.writes.comment).toBe(1)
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
