function sameContext(left, right) {
  if (left == null || right == null) return false
  return left.snapshotId === right.snapshotId
    && left.reviewRevision === right.reviewRevision
    && left.lineageRevision === right.lineageRevision
    && left.featureRelease === right.featureRelease
    && left.bundleVersion === right.bundleVersion
    && left.caseRevision === right.caseRevision
    && left.definitionVersion === right.definitionVersion
}

function initial() {
  return {
    generation: 0, matrix: null, context: null, requestedContext: null, unavailableReason: null,
  }
}

function requestMatrix(state, event) {
  return {
    ...state, generation: event.generation, matrix: null,
    requestedContext: event.context, context: state.context, unavailableReason: null,
  }
}

function staleReady(state, event) {
  if (event.generation !== state.generation) return true
  if (state.requestedContext?.snapshotId && !sameContext(event.context, state.requestedContext)) {
    return true
  }
  return Boolean(state.requestedContext?.featureRelease
    && event.context?.featureRelease !== state.requestedContext.featureRelease)
}

function readyMatrix(state, event) {
  if (staleReady(state, event)) return state
  return { ...state, matrix: event.matrix, context: event.context, unavailableReason: null }
}

function unavailableMatrix(state, event) {
  if (event.generation !== state.generation) return state
  return {
    ...state,
    matrix: event.matrix ?? { cells: [] },
    context: event.context ?? state.requestedContext ?? state.context,
    unavailableReason: event.reason ?? 'unavailable',
  }
}

function closeMatrix(state) {
  return { ...state, matrix: null, requestedContext: null, unavailableReason: null }
}

export function transitionTestMatrix(state = initial(), event = {}) {
  if (event.type === 'request') return requestMatrix(state, event)
  if (event.type === 'ready') return readyMatrix(state, event)
  if (event.type === 'unavailable') return unavailableMatrix(state, event)
  if (event.type === 'close') return closeMatrix(state)
  return state
}
