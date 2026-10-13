export function attemptSnapshot(state) {
  return { attemptId: state.attemptId, lifecycle: state.lifecycle, verdict: state.verdict,
    observations: state.observations, outstandingChecks: state.outstandingChecks,
    target: state.target, scope: state.scope, checks: state.checks,
    sources: state.sources, effort: state.effort, usage: state.usage,
    intakeAt: state.intakeAt, endedAt: state.endedAt ?? null,
    interruption: state.interruption ?? null, resumedFrom: state.resumedFrom ?? null, sourceKey: state.invocationSourceKey ?? state.sourceKey }
}

export function checkpointAttempt(state) {
  const current = attemptSnapshot(state)
  const previous = state.attempts ?? []
  return { ...state, attempts: previous.some(attempt => attempt.attemptId === current.attemptId) ?
    previous.map(attempt => attempt.attemptId === current.attemptId ? current : attempt) : [...previous, current] }
}

export function resumedPredecessor(state) {
  return checkpointAttempt(state.lifecycle === 'running' ? { ...state, lifecycle: 'interrupted', verdict: null,
    interruption: { reason: 'Resumed incomplete durable checkpoint', eventTime: { state: 'unknown', reason: 'Crash instant not captured' } } } : state)
}
