import { describe, expect, it } from 'vitest'
import { decideReviewTransition } from '../../lib/reviewLoop/reviewTransition.mjs'

describe('decideReviewTransition', () => {
  it('allows Phase 5a only to accept or self-loop', () => {
    expect(decideReviewTransition({ currentPhase: 'phase5a', disposition: 'return phase5a' }))
      .toEqual({ action: 'self_loop', currentPhase: 'phase5a', nextPhase: 'phase5a', reasonCode: 'review_return' })
  })

  it('rejects Phase 5b requests to reopen Phase 5a', () => {
    expect(decideReviewTransition({ currentPhase: 'phase5b', disposition: 'return phase5a' }))
      .toEqual({ action: 'halt', currentPhase: 'phase5b', nextPhase: null, reasonCode: 'backward_transition_forbidden' })
  })

  it('rejects unknown review targets', () => {
    expect(decideReviewTransition({ currentPhase: 'phase5b', disposition: 'return phase4a' }))
      .toEqual({ action: 'halt', currentPhase: 'phase5b', nextPhase: null, reasonCode: 'unknown_transition_target' })
  })

  it('advances an accepted review phase', () => {
    expect(decideReviewTransition({ currentPhase: 'phase5b', disposition: 'accept' }))
      .toEqual({ action: 'advance', currentPhase: 'phase5b', nextPhase: 'phase6', reasonCode: 'review_accepted' })
  })
})
