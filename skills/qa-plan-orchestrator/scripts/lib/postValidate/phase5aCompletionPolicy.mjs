// Pure completion decision for a green Phase 5a boundary.
// Ordinary self_loop must not announce PHASE_5A_COMPLETE — run.sh would enter 5b.

export class Phase5aReviewReturn extends Error {
  constructor() {
    super('PHASE5A_REVIEW_RETURN')
    this.name = 'Phase5aReviewReturn'
  }
}

export function decidePhase5aCompletion({ shouldCertify, transition } = {}) {
  if (shouldCertify) {
    return { announceComplete: true, dispatchNextRound: false }
  }
  if (transition?.action === 'self_loop') {
    return { announceComplete: false, dispatchNextRound: true }
  }
  return { announceComplete: false, dispatchNextRound: false }
}
