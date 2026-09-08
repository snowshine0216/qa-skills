// Pure completion decision for a green Phase 5b boundary.
// Ordinary self_loop must not announce PHASE_5B_COMPLETE — run.sh would enter 7.
// decideReviewTransition maps disposition `accept` to action `advance`.

export class Phase5bReviewReturn extends Error {
  constructor() {
    super('PHASE5B_REVIEW_RETURN')
    this.name = 'Phase5bReviewReturn'
  }
}

export function decidePhase5bCompletion({ transition } = {}) {
  if (transition?.action === 'advance') {
    return { announceComplete: true, dispatchNextRound: false }
  }
  if (transition?.action === 'self_loop') {
    return { announceComplete: false, dispatchNextRound: true }
  }
  return { announceComplete: false, dispatchNextRound: false }
}
