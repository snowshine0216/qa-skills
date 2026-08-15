// Pure completion decision for a green Phase 5a boundary.
// Ordinary self_loop must not announce PHASE_5A_COMPLETE — run.sh would enter 5b.

export function decidePhase5aCompletion({ shouldCertify, transition } = {}) {
  if (shouldCertify) {
    return { announceComplete: true, haltReason: null }
  }
  if (transition?.action === 'self_loop') {
    return { announceComplete: false, haltReason: 'phase5a-review-return' }
  }
  return { announceComplete: false, haltReason: null }
}
