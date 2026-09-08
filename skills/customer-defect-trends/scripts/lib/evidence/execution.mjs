function attemptId(attempt) {
  return attempt?.id ?? attempt?.attemptId ?? null
}

function matches(attempt, scenario) {
  if (attempt.planId && scenario.planId && attempt.planId !== scenario.planId) return false
  if (attempt.featureKey && scenario.featureKey && attempt.featureKey !== scenario.featureKey) {
    return false
  }
  if (attempt.scenarioId && attempt.scenarioId === scenario.id) return true
  if (attempt.checkId && scenario.checkId && attempt.checkId === scenario.checkId) return true
  if (attempt.scenarioTitle && attempt.scenarioTitle === scenario.title) return true
  return false
}

export function joinPlanToAttempts({ scenarios = [], attempts = [] }) {
  return scenarios.map((scenario) => {
    const match = attempts.find((attempt) => matches(attempt, scenario))
    if (!match) return { scenario, attempt: null, executedStatus: 'unknown' }
    if (!attemptId(match)) {
      return {
        scenario,
        attempt: match,
        executedStatus: 'unknown',
        reason: 'missing-attempt-identity',
      }
    }
    return { scenario, attempt: match, executedStatus: 'supported' }
  })
}

export function summarizePlanned({ scenarios = [], statusOverride } = {}) {
  if (statusOverride) return { status: statusOverride, scenarios }
  if (scenarios.length === 0) return { status: 'unknown', scenarios: [] }
  return { status: 'supported', scenarios }
}

export function summarizeExecuted(joins = []) {
  const attempts = joins
    .filter((row) => row.executedStatus === 'supported' && row.attempt)
    .map((row) => row.attempt)
  if (joins.length === 0) return { status: 'unknown', attempts: [] }
  const supported = joins.filter((row) => row.executedStatus === 'supported').length
  if (supported === 0) return { status: 'unknown', attempts }
  if (supported === joins.length) return { status: 'supported', attempts }
  return { status: 'partial', attempts }
}
