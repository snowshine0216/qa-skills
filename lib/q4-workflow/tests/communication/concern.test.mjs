import { expect, test } from 'vitest'
import { recordConcernDecision, readConcern, reviewConcernDecision, reopenConcern } from '../../communication/workflow.mjs'
import { reviewRiskEvidence } from '../../risk/workflow.mjs'
import { scenario, input, reference, sourced, review, later } from './fixtures/bundle.mjs'

function decisionRequest(concern, type = 'containment') {
  const facts = { decisionId: 'decision-'+type, type, concern: reference(concern), actor: 'human-owner',
    actualAt: later, description: 'Specific containing artifact verified',
    ...(type === 'residual-risk' ? { authorized: true, owner: 'Engineering', limitations: ['Required FC remains missing'] } : {}) }
  return input({ id: concern.id, concern: reference(concern), expectedRevision: concern.headRevisionId,
    recordedAt: later, sourceKey: 'decision:'+type, decision: { ...facts,
      source: sourced(facts, type === 'residual-risk' ? 'authorized-risk-decision' : 'containment-evidence') } })
}
function authorizedReview(result) {
  const facts = { type: 'user-review', concernId: result.id, revisionId: result.resultRevisionId,
    digest: result.digest, reviewer: 'steward', actualAt: later }
  return review(result, { sourceKey: 'exact:decision-review', authority: sourced(facts, 'user-review') })
}
test('only exact sourced user review closes containment; contradiction reopens without changing FC/customer/Jira facts', async () => {
  const state = await scenario()
  try {
    const pending = await recordConcernDecision(decisionRequest(state.concern), state.dependencies)
    expect(pending).toMatchObject({ exitCode: 0, concernState: 'active', review: { state: 'pending' } })
    await reviewRiskEvidence(review(pending), state.dependencies)
    const generic = await readConcern(state.concern.id, state.dependencies)
    expect(generic.concernState).toBe('active')
    const accepted = await reviewConcernDecision(authorizedReview(generic), state.dependencies)
    expect(accepted).toMatchObject({ exitCode: 0, concernState: 'contained', review: { state: 'accepted' } })
    expect(accepted.snapshot.facts.unresolved).toBe(true)
    expect(accepted.snapshot.facts.gaps).toEqual(state.concern.snapshot.facts.gaps)
    const facts = { decisionId: 'contradiction-1', type: 'reopening', concern: reference(accepted), actor: 'human-owner',
      actualAt: later, description: 'Containing artifact contradicts prior conclusion', contradicts: pending.resultRevisionId }
    const reopened = await reopenConcern(input({ id: accepted.id, concern: reference(accepted),
      expectedRevision: accepted.headRevisionId, sourceKey: 'reopen:1', recordedAt: later,
      decision: { ...facts, source: sourced(facts, 'contradictory-evidence') } }), state.dependencies)
    expect(reopened).toMatchObject({ exitCode: 0, concernState: 'active', reopened: true, review: { state: 'pending' } })
    const historical = await readConcern(accepted.id, { ...state.dependencies, revision: accepted.headRevisionId })
    expect(historical).toMatchObject({ concernState: 'contained', digest: accepted.digest })
    expect(historical.snapshot).toEqual(accepted.snapshot)
    expect(reopened.snapshot.facts.communication.decisions).toHaveLength(2)
  } finally { state.dispose() }
})
test('authorized residual risk retains owner and limitations without FC or recovery claims', async () => {
  const state = await scenario()
  try {
    const result = await recordConcernDecision(decisionRequest(state.concern, 'residual-risk'), state.dependencies)
    expect(result).toMatchObject({ exitCode: 0, concernState: 'accepted-residual-risk' })
    expect(result.snapshot.facts.gaps).toContain('Customer recovery unknown')
    expect(result.verifiedConfirmation).toBe(false)
    const bad = decisionRequest(state.concern, 'residual-risk')
    const { owner, ...facts } = bad.decision.source.facts
    expect((await recordConcernDecision({ ...bad, sourceKey: 'bad:residual', decision: {
      ...facts, source: sourced(facts, 'authorized-risk-decision') } }, state.dependencies)).exitCode).toBe(1)
  } finally { state.dispose() }
})
