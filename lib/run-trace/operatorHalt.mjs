const ASK_MARKERS = Object.freeze([
  'HALT_ROUTING_UNCONFIRMED',
  'HALT_DESIGN_LINK_UNCONFIRMED',
  'HALT_UX_PREFLIGHT',
  'HALT_COLLAPSE_UNCONFIRMED',
  'HALT_CAPABILITY_DISCOVERY_PROPOSED',
  'HALT_CLARIFICATION_UNRESOLVED',
  'HALT_STALL',
  'HALT_OUTLINE_GATE',
])

const haltTextOf = (error) => {
  if (error == null) return ''
  if (typeof error === 'string') return error
  if (error instanceof Error) return error.message || String(error)
  return String(error)
}

/** Pure: true when the halt is asking the operator to answer, not a crash. */
export function isOperatorAskHalt(error) {
  const text = haltTextOf(error)
  if (!text) return false
  if (ASK_MARKERS.some((marker) => text.includes(marker))) return true
  return text.includes('HALT_REASON:') && text.includes('NEXT_ACTION:')
}

/**
 * Pure: waiting → halted; answered → answered; abandoned without an answer → failed.
 */
export function operatorHaltDisposition({ haltText, answered = false, abandoned = false } = {}) {
  if (!isOperatorAskHalt(haltText)) return 'failed'
  if (answered) return 'answered'
  if (abandoned) return 'failed'
  return 'halted'
}

export const OPERATOR_ASK_MARKERS = ASK_MARKERS
