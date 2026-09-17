const CONTEXT_KEYS = Object.freeze([
  'snapshotId', 'reviewRevision', 'lineageRevision', 'featureRelease',
  'bundleVersion', 'caseRevision', 'definitionVersion',
])

export const NODE_IDS = Object.freeze([
  'customer', 'change', 'artifact', 'tests', 'investigation', 'action',
])

export function initialInvestigationState() {
  return {
    selectedNode: null,
    queueScroll: 0,
    activatingNode: null,
    queue: null,
    packet: null,
    displayedCaseKey: null,
    requestedCaseKey: null,
    queueContext: null,
    queueStatus: { kind: 'idle' },
    detailStatus: { kind: 'idle' },
    refreshNeeded: false,
    stale: false,
  }
}

export function sameContext(left, right) {
  return CONTEXT_KEYS.every((key) => (left?.[key] ?? null) === (right?.[key] ?? null))
}

export function sameCaseRequest(left, right) {
  return (left?.caseKey ?? null) === (right?.caseKey ?? null)
    && sameContext(left?.context, right?.context)
}

export function shouldApplyDetail({ generation, current, requested, actual }) {
  return generation === current && sameCaseRequest(requested, actual)
}

export function queueContextOf(context) {
  if (context == null) return null
  return {
    snapshotId: context.snapshotId ?? null,
    reviewRevision: context.reviewRevision ?? null,
    lineageRevision: context.lineageRevision ?? null,
    featureRelease: null,
    bundleVersion: null,
    caseRevision: null,
    definitionVersion: context.definitionVersion ?? 'customer-origins/v1',
  }
}

function withPacket(state, packet, requestedCaseKey) {
  return {
    ...state,
    packet,
    displayedCaseKey: packet.caseKey,
    requestedCaseKey,
    stale: false,
    refreshNeeded: false,
    detailStatus: {
      kind: packet.availability === 'not-collected' ? 'not-collected' : 'ready',
    },
  }
}

function applyReady(state, action) {
  if (action.stale) return state
  if (action.requestedContext && !sameContext(action.requestedContext, action.packet?.context)) {
    return state
  }
  return withPacket(state, action.packet, action.requestedCaseKey)
}

function applyError(state, action) {
  const kind = action.status === 409 ? 'stale' : action.status === 404 ? 'error' : 'unavailable'
  return {
    ...state,
    requestedCaseKey: action.requestedCaseKey,
    stale: state.packet != null,
    refreshNeeded: action.status === 409,
    detailStatus: { kind, message: action.message, status: action.status },
  }
}

export function transitionInvestigation(state = initialInvestigationState(), action = {}) {
  if (action.type === 'queue-loading') {
    return { ...state, queueStatus: { kind: 'loading' } }
  }
  if (action.type === 'queue-ready') {
    return {
      ...state, queue: action.queue, queueContext: action.queueContext,
      queueStatus: { kind: 'ready' },
    }
  }
  if (action.type === 'queue-error') {
    return { ...state, queueStatus: { kind: 'error', message: action.message } }
  }
  if (action.type === 'detail-loading') {
    return {
      ...state, requestedCaseKey: action.requestedCaseKey, selectedNode: null,
      stale: state.packet != null, detailStatus: { kind: 'loading' },
    }
  }
  if (action.type === 'detail-ready') return applyReady(state, action)
  if (action.type === 'detail-error') return applyError(state, action)
  if (action.type === 'open-node') {
    return {
      ...state, selectedNode: action.selectedNode, queueScroll: action.queueScroll ?? state.queueScroll,
      activatingNode: action.activatingNode ?? action.selectedNode,
    }
  }
  if (action.type === 'close-detail') {
    return { ...state, selectedNode: null, activatingNode: null }
  }
  if (action.type === 'restore-history') {
    return {
      ...state, selectedNode: action.selectedNode ?? null,
      queueScroll: action.queueScroll ?? state.queueScroll,
    }
  }
  if (action.type === 'set-queue-scroll') {
    return { ...state, queueScroll: action.queueScroll }
  }
  return state
}
