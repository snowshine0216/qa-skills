// Pure: whether a unit needs a fresh instance, the saved object, or the producer's
// retained live instance (BCIN-9446 Stage 3 / plan item 6). Leftover My Library
// filters are account-scoped; pinning is required when the assertion concerns that
// account's live state. Default is the saved object.

export const INSTANCE_REQUIREMENTS = Object.freeze({
  FRESH: 'fresh_instance',
  SAVED: 'saved_object',
  RETAINED: 'retained_live_instance',
})

const VALID = new Set(Object.values(INSTANCE_REQUIREMENTS))
const LIVE_STATES = new Set(['view_filter', 'prompt_answer', 'unsaved_grid_manipulation'])
const FRESH_ORACLES = new Set(['clean_prompt', 'clean_filter', 'fresh_instance'])

function signalsFreshOracle(check) {
  if (check?.requires_fresh_instance === true) return true
  return FRESH_ORACLES.has(check?.oracle)
    || FRESH_ORACLES.has(check?.oracle_initial_state)
    || FRESH_ORACLES.has(check?.required_initial_state)
}

function signalsLiveState(check) {
  if (check?.requires_live_instance === true) return true
  return LIVE_STATES.has(check?.instance_state)
}

export function resolveInstanceRequirement(unit) {
  const declared = unit?.instance_requirement
  if (VALID.has(declared)) return declared
  const checks = unit?.checks || []
  if (checks.some(signalsFreshOracle)) return INSTANCE_REQUIREMENTS.FRESH
  if (checks.some(signalsLiveState)) return INSTANCE_REQUIREMENTS.RETAINED
  return INSTANCE_REQUIREMENTS.SAVED
}
