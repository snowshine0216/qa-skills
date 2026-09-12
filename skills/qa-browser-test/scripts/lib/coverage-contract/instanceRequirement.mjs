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
  const initial = unit?.required_initial_state || []
  if (checks.some(signalsFreshOracle) || initial.some((value) => FRESH_ORACLES.has(value))) {
    return INSTANCE_REQUIREMENTS.FRESH
  }
  if (checks.some(signalsLiveState) || initial.some((value) => LIVE_STATES.has(value))) {
    return INSTANCE_REQUIREMENTS.RETAINED
  }
  return INSTANCE_REQUIREMENTS.SAVED
}

const PERSIST_LIVE_RE = /edit with current selections|remain-visible|remain visible/i

export function persistLiveHeuristic({ title, checks } = {}) {
  if (PERSIST_LIVE_RE.test(String(title ?? ''))) return true
  return (checks || []).some((check) => PERSIST_LIVE_RE.test(String(check.action ?? '')))
}

export function stampUnitInstanceRequirement(unit, context = {}) {
  const checks = context.checks ?? unit?.checks ?? []
  if (VALID.has(unit?.instance_requirement)) {
    return { ...unit, instance_requirement: unit.instance_requirement }
  }
  if (unit?.mode === 'consumption' && persistLiveHeuristic({ title: context.title, checks })) {
    return { ...unit, instance_requirement: INSTANCE_REQUIREMENTS.RETAINED }
  }
  return { ...unit, instance_requirement: resolveInstanceRequirement({ ...unit, checks }) }
}

export function stampExecutionUnits(units, { scenarios = [], checks = [] } = {}) {
  const scenarioById = new Map((scenarios || []).map((scenario) => [scenario.id, scenario]))
  return (units || []).map((unit) => {
    const scenario = scenarioById.get(unit.source_scenario_id)
    const unitChecks = (checks || []).filter((check) => check.unit_id === unit.id)
    return stampUnitInstanceRequirement(unit, { title: scenario?.title, checks: unitChecks })
  })
}
