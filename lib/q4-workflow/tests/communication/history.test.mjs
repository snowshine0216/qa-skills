import { expect, test } from 'vitest'
import { draftRiskCommunication, readCommunication, reviewCommunication, correctCommunication } from '../../communication/workflow.mjs'
import { scenario, draftInput, review, input, later } from './fixtures/bundle.mjs'
import { recordConcern, reviewRiskEvidence } from '../../risk/workflow.mjs'
import { sourced } from './fixtures/bundle.mjs'

test('exact draft review and correction retain historical review without inferring delivery', async () => {
  const state = await scenario()
  try {
    const draft = await draftRiskCommunication(draftInput(state.concern), state.dependencies)
    const accepted = await reviewCommunication(review(draft), state.dependencies)
    expect(accepted).toMatchObject({ exitCode: 0, review: { state: 'accepted', reviewedAt: later },
      communication: { delivery: { state: 'unknown' } } })
    const correction = input({ id: draft.id, expectedRevision: accepted.headRevisionId,
      revisionId: draft.resultRevisionId, digest: draft.digest, sourceKey: 'correct:draft',
      recordedAt: later, actualAt: later, source: 'Explicit wording correction', reason: 'Clarify next action',
      changes: { action: 'Await exact-target regression proof' } })
    const revised = await correctCommunication(correction, state.dependencies)
    expect(revised).toMatchObject({ exitCode: 0, review: { state: 'pending' } })
    expect(revised.reviewHistory[0].staleForCurrent).toBe(true)
    expect(revised.snapshot.draft.action).toBe('Await exact-target regression proof')
    const historical = await readCommunication(draft.id, { ...state.dependencies, revision: accepted.headRevisionId })
    expect(historical).toMatchObject({ review: { state: 'accepted' }, digest: draft.digest })
    expect(historical.snapshot).toEqual(draft.snapshot)
    expect((await reviewCommunication(review(draft), state.dependencies)).save.replay).toBe(true)
    expect((await reviewCommunication(review(draft, { sourceKey: 'stale' }), state.dependencies)).exitCode).toBe(1)
  } finally { state.dispose() }
})
test.each([['reject', 'rejected'], ['correct', 'correction-requested'], ['defer', 'pending']])
  ('%s remains a separate retained draft review disposition', async (action, expectedState) => {
    const state = await scenario()
    try {
      const draft = await draftRiskCommunication(draftInput(state.concern), state.dependencies)
      const result = await reviewCommunication(review(draft, { action, reason: 'Await source clarification' }), state.dependencies)
      expect(result).toMatchObject({ exitCode: 0, review: { state: expectedState }, communication: { delivery: { state: 'unknown' } } })
      expect((await readCommunication(draft.id, state.dependencies)).review).toEqual(result.review)
    } finally { state.dispose() }
  })
test('exact draft request replay remains a no-op after concern review and changed replay conflicts', async () => {
  const state = await scenario()
  try {
    const request = draftInput(state.concern)
    const draft = await draftRiskCommunication(request, state.dependencies)
    await reviewRiskEvidence(review(state.concern), state.dependencies)
    expect(await draftRiskCommunication(request, state.dependencies)).toMatchObject({ exitCode: 0, save: { replay: true }, digest: draft.digest })
    expect((await draftRiskCommunication({ ...request, action: 'Changed source content' }, state.dependencies)).error).toBe('SOURCE_CONFLICT')
  } finally { state.dispose() }
})
test('a corrected concern stales current draft review while exact historical review stays visible', async () => {
  const state = await scenario()
  try {
    const draft = await draftRiskCommunication(draftInput(state.concern), state.dependencies)
    const accepted = await reviewCommunication(review(draft), state.dependencies)
    const facts = { ...state.concern.snapshot.facts, impact: { ...state.concern.snapshot.facts.impact,
      description: 'New source contradicts the prior impact' } }
    await recordConcern({ id: state.concern.id, expectedRevision: state.concern.headRevisionId,
      sourceKey: 'source:changed', actor: 'steward', recordedAt: later, facts, source: sourced(facts, 'jira-history') }, state.dependencies)
    expect(await readCommunication(draft.id, state.dependencies)).toMatchObject({ review: { state: 'stale' }, linkedConcern: 'stale' })
    expect((await reviewCommunication(review(accepted, { sourceKey: 'new:review' }), state.dependencies)).exitCode).toBe(1)
    expect(await readCommunication(draft.id, { ...state.dependencies, revision: accepted.headRevisionId }))
      .toMatchObject({ review: { state: 'accepted' }, historical: true })
  } finally { state.dispose() }
})
