import { expect, test } from 'vitest'
import * as operations from '../../communication/workflow.mjs'
import { scenario, draftInput, eventInput, sourced, input, reference, review, at, later } from './fixtures/bundle.mjs'

test('separate negative feedback and action evidence never imply positive usefulness', async () => {
  const state = await scenario()
  try {
    const draft = await operations.draftRiskCommunication(draftInput(state.concern), state.dependencies)
    const result = await operations.importCommunicationEvent(eventInput(draft, draft, 'feedback', { judgment: 'not-useful' }), state.dependencies)
    expect(result.communication).toMatchObject({ usefulness: { state: 'known', judgment: 'not-useful' },
      feedback: { state: 'known' }, action: { state: 'unknown' }, decision: { state: 'unknown' }, delivery: { state: 'unknown' } })
    const duplicate = eventInput(result, draft, 'feedback', { judgment: 'useful' })
    expect((await operations.importCommunicationEvent({ ...duplicate, sourceKey: 'duplicate:new-source' }, state.dependencies)).error).toBe('SOURCE_CONFLICT')
  } finally { state.dispose() }
})
test('competing material send sources remain unknown until an explicit sourced correction', async () => {
  const state = await scenario()
  try {
    const draft = await operations.draftRiskCommunication(draftInput(state.concern), state.dependencies)
    const first = await operations.importCommunicationEvent(eventInput(draft, draft, 'human-send',
      { eventId: 'send-first', recipients: 'Release reviewer' }), state.dependencies)
    const second = await operations.importCommunicationEvent(eventInput(first, draft, 'human-send',
      { eventId: 'send-second', recipients: 'Different recipient' }), state.dependencies)
    expect(second.communication.delivery.state).toBe('unknown')
    const corrected = await operations.importCommunicationEvent(eventInput(second, draft, 'human-send',
      { eventId: 'send-corrected', recipients: 'Release reviewer', supersedes: 'send-second', reason: 'Human source corrects recipient' }), state.dependencies)
    expect(corrected.communication.delivery).toMatchObject({ state: 'known', actualAt: later })
    expect(corrected.snapshot.events).toHaveLength(3)
  } finally { state.dispose() }
})
test('current missing decision evidence exposes the saved history and cannot remain closed', async () => {
  const state = await scenario()
  try {
    const facts = { decisionId: 'residual-proof', type: 'residual-risk', concern: reference(state.concern),
      actor: 'human-owner', actualAt: later, description: 'Authorized bounded residual risk',
      authorized: true, owner: 'Engineering', limitations: ['No FC/customer recovery proof'] }
    const result = await operations.recordConcernDecision(input({ id: state.concern.id, concern: reference(state.concern),
      expectedRevision: state.concern.headRevisionId, sourceKey: 'residual:proof', recordedAt: later,
      decision: { ...facts, source: sourced(facts, 'authorized-risk-decision') } }), state.dependencies)
    expect(result.concernState).toBe('accepted-residual-risk')
    const changed = await operations.readConcern(result.id, { ...state.dependencies,
      evidenceReader: async () => ({ status: 'missing' }) })
    expect(changed).toMatchObject({ exitCode: 0, concernState: 'active', snapshot: { facts: { unresolved: true } } })
    expect(changed.snapshot.facts.communication.decisions).toHaveLength(1)
  } finally { state.dispose() }
})
test('contradiction cannot point at an intake revision without a resolution decision', async () => {
  const state = await scenario()
  try {
    const facts = { decisionId: 'unsupported-reopen', type: 'reopening', concern: reference(state.concern),
      actor: 'human-owner', actualAt: later, description: 'No prior closure decision', contradicts: state.concern.resultRevisionId }
    const result = await operations.reopenConcern(input({ id: state.concern.id, concern: reference(state.concern),
      expectedRevision: state.concern.headRevisionId, sourceKey: 'unsupported:reopen', recordedAt: later,
      decision: { ...facts, source: sourced(facts, 'contradictory-evidence') } }), state.dependencies)
    expect(result).toMatchObject({ exitCode: 1, error: 'INVALID_CONTRADICTION' })
  } finally { state.dispose() }
})
