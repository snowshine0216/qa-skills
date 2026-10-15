import { expect, test, vi } from 'vitest'
import * as operations from '../../communication/workflow.mjs'
import { scenario, draftInput, review, eventInput, input, sourced, reference, later } from './fixtures/bundle.mjs'

test('draft, review and imported acknowledgment call no external transport and cannot close a concern', async () => {
  const state = await scenario(), transport = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('PROHIBITED_TRANSPORT'))
  try {
    const draft = await operations.draftRiskCommunication(draftInput(state.concern), state.dependencies)
    const accepted = await operations.reviewCommunication(review(draft), state.dependencies)
    const ack = await operations.importCommunicationEvent(eventInput(accepted, draft, 'acknowledgment'), state.dependencies)
    expect(ack.communication).toMatchObject({ delivery: { state: 'unknown' }, acknowledgment: { state: 'known' }, usefulness: { state: 'unknown' } })
    expect((await operations.readConcern(state.concern.id, state.dependencies)).concernState).toBe('active')
    const facts = { decisionId: 'ack-only', type: 'acknowledgment', actor: 'recipient', actualAt: later,
      concern: draft.snapshot.draft.concern, description: 'Received' }
    expect((await operations.recordConcernDecision(input({ id: state.concern.id,
      decision: { ...facts, source: sourced(facts) } }), state.dependencies)).exitCode).toBe(1)
    expect(transport).not.toHaveBeenCalled()
    expect(Object.keys(operations).some(key => /^(send|publish|post|transition|signoff)/i.test(key))).toBe(false)
  } finally { transport.mockRestore(); state.dispose() }
})
test('concern containment review and contradiction reopening also call no external transport', async () => {
  const state = await scenario(), transport = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('PROHIBITED_TRANSPORT'))
  try {
    const facts = { decisionId: 'safe-containment', type: 'containment', concern: reference(state.concern),
      actor: 'human-owner', actualAt: later, description: 'Specific artifact containment' }
    const pending = await operations.recordConcernDecision(input({ id: state.concern.id, concern: reference(state.concern),
      expectedRevision: state.concern.headRevisionId, sourceKey: 'safe:containment', recordedAt: later,
      decision: { ...facts, source: sourced(facts, 'containment-evidence') } }), state.dependencies)
    const authority = { type: 'user-review', concernId: pending.id, revisionId: pending.resultRevisionId,
      digest: pending.digest, reviewer: 'steward', actualAt: later }
    const closed = await operations.reviewConcernDecision(review(pending, { authority: sourced(authority, 'user-review') }), state.dependencies)
    expect(closed.concernState).toBe('contained')
    const contradiction = { decisionId: 'safe-contradiction', type: 'reopening', concern: reference(closed),
      actor: 'human-owner', actualAt: later, description: 'Source contradicts containment', contradicts: pending.resultRevisionId }
    const reopened = await operations.reopenConcern(input({ id: closed.id, concern: reference(closed),
      expectedRevision: closed.headRevisionId, sourceKey: 'safe:reopen', recordedAt: later,
      decision: { ...contradiction, source: sourced(contradiction, 'contradictory-evidence') } }), state.dependencies)
    expect(reopened).toMatchObject({ exitCode: 0, concernState: 'active', reopened: true })
    expect(transport).not.toHaveBeenCalled()
  } finally { transport.mockRestore(); state.dispose() }
})
test.each([
  { apiVersion: 'q4-workflow/v2' }, { schema: 'q4-workflow-evidence/v2' },
  { permitted: false }, { actor: '' }, { recordedAt: 'yesterday' }, { id: '../escape' },
  { recipients: { state: 'unknown' } }, { owner: { state: 'known' } },
])('invalid or unsafe draft input %j appends no draft', async invalid => {
  const state = await scenario()
  try {
    expect((await operations.draftRiskCommunication({ ...draftInput(state.concern), ...invalid }, state.dependencies)).exitCode).toBe(1)
    expect((await operations.readCommunication('draft-11', state.dependencies)).error).toBe('RECORD_NOT_FOUND')
  } finally { state.dispose() }
})
