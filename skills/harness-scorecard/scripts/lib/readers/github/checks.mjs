// firstCiGreen from `statusCheckRollup` (the checks on the PR head commit). Pure.
// true: every check completed and none failed. false: any check failed. null: none, or still pending.
// A CheckRun carries status + conclusion; a StatusContext carries one state.
const FAILED = new Set(['FAILURE', 'ERROR', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED', 'STARTUP_FAILURE'])
const PENDING_STATES = new Set(['PENDING', 'EXPECTED'])

const outcomeOf = (check) => {
  if (check?.__typename === 'StatusContext') {
    if (FAILED.has(check.state)) return 'failed'
    return PENDING_STATES.has(check.state) ? 'pending' : 'passed'
  }
  if (check?.status !== 'COMPLETED') return 'pending'
  return FAILED.has(check.conclusion) ? 'failed' : 'passed'
}

export const firstCiGreen = (checks) => {
  const outcomes = (Array.isArray(checks) ? checks : []).map(outcomeOf)
  if (outcomes.includes('failed')) return false
  if (outcomes.length === 0 || outcomes.includes('pending')) return null
  return true
}
