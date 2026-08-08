import { describe, expect, it } from 'vitest'
import { deriveReviewState, validateReviewTransition } from '../lib/reviewLifecycle.mjs'

const proposal = Object.freeze({ artifact_id: 'proposal:advanced-sort', kind: 'staging-proposal', status: 'needs-review', governable: true, digest: 'sha256:current' })
const system = Object.freeze({ artifact_id: 'system-inventory', kind: 'system-file', status: 'current', governable: false, digest: 'sha256:system' })

const event = (type, overrides = {}) => Object.freeze({ event_id: `event:${type}`, type, artifact_id: proposal.artifact_id, artifact_digest: proposal.digest, reason: null, evidence_refs: [], ...overrides })

describe('artifact review lifecycle', () => {
  it('derives a fresh proposal without mutating artifact or events', () => {
    const state = deriveReviewState({ artifact: proposal, events: [] })
    expect(state).toEqual({ status: 'needs-review', governable: true, active_change_request: null, available_actions: ['approve', 'request-changes', 'reject'] })
    expect(proposal).not.toHaveProperty('review_state')
  })

  it('requires non-whitespace request text and validates the current digest', () => {
    const current = deriveReviewState({ artifact: proposal, events: [] })
    expect(() => validateReviewTransition({ artifact: proposal, current, action: 'request-changes', reason: '   ', expected_digest: proposal.digest })).toThrow('required')
    expect(() => validateReviewTransition({ artifact: proposal, current, action: 'approve', expected_digest: 'sha256:stale' })).toThrow('stale')
    expect(validateReviewTransition({ artifact: proposal, current, action: 'request-changes', reason: 'State the subtotal invariant.', expected_digest: proposal.digest })).toMatchObject({ type: 'review.change-requested', reason: 'State the subtotal invariant.', status: 'changes-requested' })
  })

  it('derives an active request after reload and retracts append-only by event ID', () => {
    const request = event('review.change-requested', { reason: 'Clarify null sorting.' })
    const current = deriveReviewState({ artifact: proposal, events: [request] })
    expect(current).toMatchObject({ status: 'changes-requested', active_change_request: request, available_actions: ['approve', 'retract-change-request', 'reject'] })
    expect(validateReviewTransition({ artifact: proposal, current, action: 'retract-change-request', reason: 'Correction is addressed.', expected_digest: proposal.digest })).toMatchObject({ type: 'review.change-request.retracted', evidence_refs: [request.event_id], status: 'needs-review' })
    expect(deriveReviewState({ artifact: proposal, events: [request, event('review.change-request.retracted', { evidence_refs: [request.event_id] })] })).toMatchObject({ status: 'needs-review', active_change_request: null })
  })

  it('makes approval and rejection terminal without implying application or deletion', () => {
    const fresh = deriveReviewState({ artifact: proposal, events: [] })
    expect(validateReviewTransition({ artifact: proposal, current: fresh, action: 'approve', reason: 'Approved after review.', expected_digest: proposal.digest })).toMatchObject({ type: 'review.approved', application_state: 'not-applied', status: 'approved' })
    expect(validateReviewTransition({ artifact: proposal, current: fresh, action: 'reject', reason: 'Duplicates existing knowledge.', expected_digest: proposal.digest })).toMatchObject({ type: 'review.rejected', application_state: 'preserved', status: 'rejected' })
    expect(deriveReviewState({ artifact: proposal, events: [event('review.approved')] }).available_actions).toEqual([])
    expect(deriveReviewState({ artifact: proposal, events: [event('review.rejected')] }).available_actions).toEqual([])
  })

  it('forbids system immutable processed and rejected artifacts', () => {
    for (const artifact of [system, { ...proposal, governable: false }, { ...proposal, status: 'processed' }, { ...proposal, status: 'rejected' }]) {
      const current = deriveReviewState({ artifact, events: [] })
      expect(current.available_actions).toEqual([])
      expect(() => validateReviewTransition({ artifact, current, action: 'approve', expected_digest: artifact.digest })).toThrow(/cannot be governed/i)
    }
  })

  it('supports Request changes and Reject for authored Draft knowledge', () => {
    const draft = { artifact_id: 'draft:article', kind: 'live-article', status: 'draft', governable: true, digest: 'sha256:draft' }
    const current = deriveReviewState({ artifact: draft, events: [] })
    expect(current.available_actions).toEqual(['request-changes', 'reject'])
    expect(validateReviewTransition({ artifact: draft, current, action: 'request-changes', reason: 'Clarify scope.', expected_digest: draft.digest })).toMatchObject({ status: 'changes-requested' })
    expect(validateReviewTransition({ artifact: draft, current, action: 'reject', reason: 'Invalid source.', expected_digest: draft.digest })).toMatchObject({ status: 'rejected' })
  })
})
