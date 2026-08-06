const MAX_CALLS = 4
const completed = (state, action) => (state.calls ?? []).some((call) => call.action === action)
const list = (value) => Array.isArray(value) ? value.filter(Boolean) : []

function decision(state, action, reason) {
  const callsUsed = (state.calls ?? []).length
  return {
    action,
    selected: action !== 'complete',
    reason,
    calls_used: callsUsed,
    calls_remaining: Math.max(0, (state.max_calls ?? MAX_CALLS) - callsUsed),
  }
}

export function nextDynamicAction(state = {}) {
  if (!completed(state, 'analyze')) return decision(state, 'analyze', 'mandatory evidence and risk synthesis is required before continuing')
  if (!completed(state, 'draft')) return decision(state, 'draft', 'mandatory plan drafting is required before continuing')
  const gaps = list(state.validation?.blocking_gaps)
  if (gaps.length === 0) return decision(state, 'complete', 'deterministic draft validation found no blocking gaps')
  if (!completed(state, 'review')) return decision(state, 'review', `deterministic validation found: ${gaps.join('; ')}`)
  const findings = list(state.review?.blocking_findings)
  if (findings.length === 0) return decision(state, 'complete', 'review found no blocking findings requiring a rewrite')
  if (!completed(state, 'refactor')) return decision(state, 'refactor', `review requires: ${findings.join('; ')}`)
  return decision(state, 'complete', 'refactor completed within the four-call budget')
}

export function recordDynamicCompletion(state = {}, completion = {}) {
  const calls = state.calls ?? []
  const maxCalls = state.max_calls ?? MAX_CALLS
  if (calls.length >= maxCalls) throw new Error(`subagent budget exhausted: ${calls.length}/${maxCalls}`)
  if (!['analyze', 'draft', 'review', 'refactor'].includes(completion.action)) {
    throw new Error(`unknown dynamic action: ${completion.action}`)
  }
  return { ...state, max_calls: maxCalls, calls: [...calls, { ...completion }] }
}

export function assertScoreReady({ armId, task = {} }) {
  if (armId === 'control') return true
  if (task.pending_action) throw new Error(`cannot score while ${task.pending_action.action} is pending`)
  if (armId === 'template-only') {
    if (task.template_completed !== true) throw new Error('template-only workflow is not complete')
    return true
  }
  const decision = nextDynamicAction(task.dynamic_state)
  if (decision.action !== 'complete') throw new Error(`dynamic workflow is not complete; next action is ${decision.action}`)
  return true
}
