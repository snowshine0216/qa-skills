const MAX_CALLS = 4
const list = (value) => Array.isArray(value) ? value.filter(Boolean) : []
const completed = (state, action) => list(state?.calls).some((call) => call.action === action)

function decision(state, action, reason) {
  const callsUsed = list(state?.calls).length
  const maxCalls = state?.max_calls ?? MAX_CALLS
  return {
    action,
    selected: action !== 'complete',
    reason,
    calls_used: callsUsed,
    calls_remaining: Math.max(0, maxCalls - callsUsed),
  }
}

export function nextAction(state = {}) {
  if (!completed(state, 'analyze')) return decision(state, 'analyze', 'typed evidence analysis is required before continuing')
  if (!completed(state, 'draft')) return decision(state, 'draft', 'coverage-boilerplate drafting is required before continuing')
  const gaps = list(state.validation?.blocking_gaps)
  if (gaps.length === 0) return decision(state, 'complete', 'draft satisfies structural, lens, journey, and traceability gates')
  if (!completed(state, 'review')) return decision(state, 'review', `deterministic validation found: ${gaps.join('; ')}`)
  const findings = list(state.review?.blocking_findings)
  if (findings.length === 0) return decision(state, 'complete', 'review found no blocking rewrite')
  if (!completed(state, 'refactor')) return decision(state, 'refactor', `review requires: ${findings.join('; ')}`)
  return decision(state, 'complete', 'refactor completed within the four-call budget')
}

export function recordCompletion(state = {}, completion = {}) {
  const calls = list(state.calls)
  const maxCalls = state.max_calls ?? MAX_CALLS
  if (calls.length >= maxCalls) throw new Error(`subagent budget exhausted: ${calls.length}/${maxCalls}`)
  if (!['analyze', 'draft', 'review', 'refactor'].includes(completion.action)) throw new Error(`unknown dynamic action: ${completion.action}`)
  return { ...state, max_calls: maxCalls, calls: [...calls, { ...completion }] }
}
