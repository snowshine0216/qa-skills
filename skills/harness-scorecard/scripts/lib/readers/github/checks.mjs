// CI verdict of one commit's checks. Pure. Input: the GraphQL rollup shape (`statusCheckRollup`), or
// REST check runs + commit statuses mapped onto it by restChecks. firstCi.mjs decides which commit.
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

const upper = (value) => (typeof value === 'string' ? value.toUpperCase() : null)

// GET commits/{sha}/check-runs and /status bodies → the rollup shape (REST uses lower case).
export const restChecks = (checkRunsBody, statusBody) => [
  ...(checkRunsBody?.check_runs ?? []).map((r) => ({ __typename: 'CheckRun', status: upper(r?.status), conclusion: upper(r?.conclusion) })),
  ...(statusBody?.statuses ?? []).map((s) => ({ __typename: 'StatusContext', state: upper(s?.state) })),
]

export const firstCiGreen = (checks) => {
  const outcomes = (Array.isArray(checks) ? checks : []).map(outcomeOf)
  if (outcomes.includes('failed')) return false
  if (outcomes.length === 0 || outcomes.includes('pending')) return null
  return true
}
