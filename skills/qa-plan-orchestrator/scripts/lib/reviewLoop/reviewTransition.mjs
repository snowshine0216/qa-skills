const REVIEW_PHASES = ['phase5a', 'phase5b']

const NEXT_PHASE = {
  phase5a: 'phase5b',
  phase5b: 'phase6',
}

export function isReviewPhase(phaseId) {
  return REVIEW_PHASES.includes(String(phaseId || '').trim().toLowerCase())
}

export function isLegacyReviewSelfLoop({ phaseId, currentPhase, phaseGate, returnToPhase }) {
  return isReviewPhase(phaseId) && phaseId === String(returnToPhase || '').trim().toLowerCase() && currentPhase === phaseGate
}

function halt(currentPhase, reasonCode) {
  return { action: 'halt', currentPhase, nextPhase: null, reasonCode }
}

export function decideReviewTransition({ currentPhase, disposition }) {
  const phase = String(currentPhase || '').trim().toLowerCase()
  const value = String(disposition || '').trim().toLowerCase()
  if (!REVIEW_PHASES.includes(phase)) return halt(phase, 'unknown_current_phase')
  if (value === 'accept') {
    return { action: 'advance', currentPhase: phase, nextPhase: NEXT_PHASE[phase], reasonCode: 'review_accepted' }
  }
  const match = value.match(/^return\s+(phase5a|phase5b|phase6)$/)
  if (!match) return halt(phase, 'unknown_transition_target')
  const target = match[1]
  if (REVIEW_PHASES.indexOf(target) < REVIEW_PHASES.indexOf(phase)) return halt(phase, 'backward_transition_forbidden')
  if (target !== phase) return halt(phase, 'non_self_return_forbidden')
  return { action: 'self_loop', currentPhase: phase, nextPhase: phase, reasonCode: 'review_return' }
}

export function applyReviewTransition(task, transition) {
  return {
    ...task,
    review_transition: transition,
    return_to_phase: transition.action === 'self_loop' ? transition.nextPhase : null,
  }
}
