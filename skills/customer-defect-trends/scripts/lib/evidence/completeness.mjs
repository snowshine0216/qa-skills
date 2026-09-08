export function completeStatus(reason = 'full-body') {
  return Object.freeze({
    status: 'complete',
    truncated: false,
    serverHasMore: false,
    capReason: null,
    reason,
  })
}

export function truncatedStatus({
  capReason = 'client-row-cap',
  reason = 'truncated',
  serverHasMore = true,
} = {}) {
  return Object.freeze({
    status: 'truncated',
    truncated: true,
    serverHasMore,
    capReason,
    reason,
  })
}

export function unknownStatus(reason) {
  return Object.freeze({
    status: 'unknown',
    truncated: false,
    serverHasMore: false,
    capReason: null,
    reason,
  })
}

export function unavailableStatus({ capReason = null, reason }) {
  return Object.freeze({
    status: 'unavailable',
    truncated: false,
    serverHasMore: false,
    capReason,
    reason,
  })
}

export function canSupportAbsence(completeness) {
  return completeness?.status === 'complete' && completeness.truncated === false
}
