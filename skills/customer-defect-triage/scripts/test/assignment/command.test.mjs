import { describe, expect, it } from 'vitest'
import { appendOutcome } from '../../lib/assignment/outcomes.mjs'
import {
  createAssignmentCommand, hashAssignmentPayload, resumeAssignmentCommand,
} from '../../lib/assignment/command.mjs'
import { outcomeEntry } from './outcomes.test.mjs'
import {
  COMMAND, FINGERPRINT, ISSUE_KEY, NOW, PCHEN, REV, XUYIN, YAOLLI, assignRequest, assignmentPayload,
  baseDeps, fakeJira, hashPayload, loadedDirectory, markerComment, projectionsFor, rosterVersion,
} from './fixtures.mjs'

describe('assignment command identity', () => {
  it('binds an immutable hash over the declared request facts', () => {
    const base = assignmentPayload()
    const hash = hashAssignmentPayload(base)
    expect(hash).toBe(hashPayload(base))
    expect(hashAssignmentPayload({ ...base, selectedAccountId: PCHEN })).not.toBe(hash)
    expect(hashAssignmentPayload({ ...base, actionKind: 'reassign' })).not.toBe(hash)
    expect(hashAssignmentPayload({ ...base, expectedSourceRevision: '2026-08-14T11:00:00.000Z' })).not.toBe(hash)
    expect(hashAssignmentPayload({ ...base, rosterPolicyVersion: '0'.repeat(64) })).not.toBe(hash)
    expect(hashAssignmentPayload({ ...base, operatorAccountId: PCHEN })).not.toBe(hash)
    expect(hashAssignmentPayload({ ...base, directoryVersion: '1'.repeat(64) })).not.toBe(hash)
    expect(hashAssignmentPayload({ ...base, overrideReason: 'capacity' })).not.toBe(hash)
    expect(hashAssignmentPayload({ ...base, proposalDecisionFingerprint: 'b'.repeat(64) })).not.toBe(hash)
    expect(hashAssignmentPayload({
      ...base, proposalDecisionFingerprint: null, priorCommandId: 'cmd-0',
      originProposalDecisionRef: FINGERPRINT,
    })).not.toBe(hash)
    expect(hashAssignmentPayload({ ...base, displayName: 'ignored' })).toBe(hash)
  })

  it('returns 409 when the same id is reused with a different hash', async () => {
    const deps = baseDeps()
    const first = await createAssignmentCommand(assignRequest(), projectionsFor(), deps)
    const conflict = await createAssignmentCommand(
      assignRequest({ selectedAccountId: PCHEN, overrideReason: 'capacity' }),
      projectionsFor(),
      deps,
    )
    expect(first.commandId).toBe('cmd-1')
    expect(first.payloadHash).toBe(hashAssignmentPayload(assignmentPayload()))
    expect(conflict.status).toBe(409)
    expect(conflict.completed).toBe(false)
    expect(conflict.payloadHash).toBe(first.payloadHash)
  })

  it('resumes the same id when the hash matches', async () => {
    const deps = baseDeps({
      jiraOptions: { reread: COMMAND.currentAssignee ? null : undefined, comments: [markerComment({ commandId: 'cmd-1' })] },
    })
    deps.jira = fakeJira({
      reread: { key: ISSUE_KEY, fields: { assignee: { accountId: YAOLLI }, updated: REV } },
      comments: [markerComment({ commandId: 'cmd-1', payloadHash: hashPayload() })],
    })
    Object.assign(deps, deps.jira)
    const first = await createAssignmentCommand(assignRequest(), projectionsFor(), deps)
    const resumed = await createAssignmentCommand(assignRequest(), projectionsFor(), deps)
    expect(resumed.commandId).toBe(first.commandId)
    expect(resumed.payloadHash).toBe(first.payloadHash)
    expect(resumed.status).not.toBe(409)
  })

  it('freezes the recorded-operator snapshot and rejects substitution on resume', async () => {
    const deps = baseDeps()
    const created = await createAssignmentCommand(assignRequest(), projectionsFor(), deps)
    expect(created.operatorSnapshot).toEqual({
      accountId: XUYIN,
      displayName: 'xuyin',
      directoryVersion: loadedDirectory().version,
      source: 'self_selected',
      verified: false,
    })
    expect(created.assignmentCommand.selectedAccountId).toBe(YAOLLI)
    await expect(resumeAssignmentCommand(created, {
      ...deps, accountId: PCHEN,
    })).rejects.toThrow(/substitut/i)
  })

  it('requires the override enum only when selected differs from an accepted origin', async () => {
    const matching = await createAssignmentCommand(
      assignRequest({ commandId: 'cmd-match', overrideReason: null }),
      projectionsFor(),
      baseDeps(),
    )
    expect(matching.overrideReason).toBeNull()
    await expect(createAssignmentCommand(
      assignRequest({ commandId: 'cmd-bad-null', selectedAccountId: PCHEN, overrideReason: null }),
      projectionsFor(),
      baseDeps(),
    )).rejects.toThrow(/override/i)
    await expect(createAssignmentCommand(
      assignRequest({ commandId: 'cmd-bad-reason', overrideReason: 'capacity' }),
      projectionsFor(),
      baseDeps(),
    )).rejects.toThrow(/override/i)
    const overridden = await createAssignmentCommand(
      assignRequest({ commandId: 'cmd-over', selectedAccountId: PCHEN, overrideReason: 'domain_mismatch' }),
      projectionsFor(),
      baseDeps(),
    )
    expect(overridden.overrideReason).toBe('domain_mismatch')
    const none = await createAssignmentCommand(
      assignRequest({ commandId: 'cmd-none', overrideReason: null }),
      projectionsFor({ proposalDecision: { disposition: 'human_review_required', proposedQePOC: null, fingerprint: FINGERPRINT } }),
      baseDeps(),
    )
    expect(none.overrideReason).toBeNull()
    expect(rosterVersion()).toMatch(/^[a-f0-9]{64}$/)
  })

  it('evaluates reassignment override against the prior command origin, not the current projection', async () => {
    const deps = baseDeps()
    deps.store.put({
      ...COMMAND, commandId: 'cmd-1', state: 'completed', completed: true,
      originAccountId: YAOLLI, originProposalDecisionRef: FINGERPRINT,
    })
    const changedProjection = projectionsFor({
      proposalDecision: {
        disposition: 'accepted', proposedQePOC: { accountId: PCHEN }, fingerprint: 'c'.repeat(64),
      },
    })
    await expect(createAssignmentCommand(assignRequest({
      commandId: 'cmd-reassign', actionKind: 'reassign', selectedAccountId: PCHEN,
      priorCommandId: 'cmd-1', originProposalDecisionRef: FINGERPRINT, overrideReason: null,
    }), changedProjection, deps)).rejects.toThrow(/override/i)
    const overridden = await createAssignmentCommand(assignRequest({
      commandId: 'cmd-reassign-ok', actionKind: 'reassign', selectedAccountId: PCHEN,
      priorCommandId: 'cmd-1', originProposalDecisionRef: FINGERPRINT, overrideReason: 'capacity',
    }), changedProjection, deps)
    expect(overridden.overrideReason).toBe('capacity')
    expect(overridden.originAccountId).toBe(YAOLLI)
    expect(overridden.originProposalDecisionRef).toBe(FINGERPRINT)
  })

  it('keeps the operator snapshot and stores reason outside the payload hash', async () => {
    let journal = []
    const created = await createAssignmentCommand(
      assignRequest({ assignmentReason: 'capacity', assignmentNote: 'on call' }),
      projectionsFor(),
      baseDeps({
        appendOutcome: (entry) => {
          journal = appendOutcome(journal, entry)
        },
      }),
    )
    expect(created.operatorSnapshot).toMatchObject({
      accountId: XUYIN,
      displayName: 'xuyin',
      source: 'self_selected',
    })
    expect(created.assignmentReason).toBe('capacity')
    expect(created.assignmentNote).toBe('on call')
    expect(hashAssignmentPayload(assignmentPayload({ assignmentReason: 'capacity' })))
      .toBe(hashAssignmentPayload(assignmentPayload()))
    expect(journal).toHaveLength(1)
    expect(journal[0]).toMatchObject({
      at: NOW,
      issueKey: ISSUE_KEY,
      actorAccountId: XUYIN,
      selectedAccountId: YAOLLI,
      assignmentReason: 'capacity',
      assignmentNote: 'on call',
      proposal: YAOLLI,
      commandId: 'cmd-1',
    })
    expect(() => { journal[0].assignmentReason = 'other' }).toThrow()
  })

  it('outcomes append is immutable', () => {
    const first = appendOutcome([], outcomeEntry())
    const second = appendOutcome(first, outcomeEntry({ commandId: 'cmd-2' }))
    expect(second).not.toBe(first)
    expect(first).toHaveLength(1)
    expect(Object.isFrozen(first[0])).toBe(true)
    expect(() => { first[0].assignmentReason = 'other' }).toThrow()
  })
})
