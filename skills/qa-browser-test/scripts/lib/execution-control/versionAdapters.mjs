const tally = (rows) => rows.reduce((counts, row) => ({ ...counts, [row.status]: (counts[row.status] ?? 0) + 1 }), {})
const latestBy = (events, key) => new Map((events ?? []).map((event) => [event[key], event]))
const attemptedStatus = (status) => !['pending', 'conditional', 'manual_required', 'unsupported'].includes(status)
const statusOfGroup = (rows) => {
  const statuses = rows.map((row) => row.status)
  if (statuses.some((status) => status === 'fail')) return 'fail'
  if (statuses.some((status) => status === 'blocked')) return 'blocked'
  if (statuses.some((status) => ['running', 'in_progress'].includes(status))) return 'running'
  if (statuses.some((status) => ['pending', 'manual_required'].includes(status))) return 'pending'
  if (statuses.length > 0 && statuses.every((status) => status === 'pass')) return 'pass'
  return statuses[0] ?? 'pending'
}

const v1State = ({ task, resultsById = {} }) => {
  const units = (task?.scenarios ?? []).map((scenario) => {
    const result = resultsById[scenario.id]
    const status = result?.status ?? scenario.status ?? 'pending'
    return { id: scenario.id, status, attempted: result != null || attemptedStatus(status) }
  })
  return { scenarios: units, units, checks: null }
}

const initialCheckStatus = (check) => check.initial_status ?? (check.status_kind === 'conditional' ? 'conditional' : 'pending')

const unitStatusFromChecks = (unit, checks) => {
  if (unit.initial_status && unit.initial_status !== 'pending') return unit.initial_status
  if (unit.kind === 'unsupported') return 'unsupported'
  if (unit.kind === 'manual') return 'manual_required'
  const statuses = checks.map((check) => check.status)
  if (statuses.includes('fail') || statuses.includes('flaky')) return 'fail'
  if (statuses.includes('blocked')) return 'blocked'
  if (statuses.includes('in_progress')) return 'running'
  if (statuses.length > 0 && statuses.every((status) => status === 'pass')) return 'pass'
  return unit.initial_status ?? 'pending'
}

const v2State = ({ manifest, checkJournals = {} }) => {
  const checks = (manifest?.checks ?? []).map((check) => {
    const event = latestBy(checkJournals[check.unit_id], 'check_id').get(check.check_id)
    return { id: check.check_id, unit_id: check.unit_id, status: event?.status ?? initialCheckStatus(check), attempted: event != null }
  })
  const units = (manifest?.execution_units ?? []).map((unit) => {
    const id = unit.id ?? unit.unit_id
    const unitChecks = checks.filter((check) => check.unit_id === id)
    const status = unitStatusFromChecks(unit, unitChecks)
    return { id, status, source_scenario_id: unit.source_scenario_id,
      attempted: unitChecks.some((check) => check.attempted) || attemptedStatus(status) }
  })
  const scenarios = (manifest?.source_scenarios ?? []).map((scenario) => {
    const members = units.filter((unit) => unit.source_scenario_id === scenario.id)
    return { id: scenario.id, status: statusOfGroup(members), member_ids: members.map((unit) => unit.id),
      attempted: members.some((unit) => unit.attempted) }
  })
  return { scenarios, units, checks }
}

const v3State = ({ manifest, journal }) => {
  const events = latestBy(journal?.events, 'unit_id')
  const units = (manifest?.execution_units ?? manifest?.units ?? []).map((unit) => {
    const id = unit.unit_id ?? unit.id
    const event = events.get(id)
    const status = event?.status ?? unit.initial_status ?? 'pending'
    return { id, status, campaign_id: unit.campaign_id, attempted: event != null || attemptedStatus(status),
      check_ids: unit.check_ids ?? [] }
  })
  const scenarios = (manifest?.campaigns ?? manifest?.source_scenarios ?? []).map((scenario) => {
    const members = units.filter((unit) => unit.campaign_id === scenario.id)
    return { id: scenario.id, status: statusOfGroup(members), member_ids: members.map((unit) => unit.id),
      attempted: members.some((unit) => unit.attempted) }
  })
  return { scenarios, units, checks: null }
}

export function readVersionedExecutionState(input) {
  if (![1, 2, 3].includes(input.version ?? 1) || (!input.manifest && input.version !== 1)) {
    return { version: input.version, available: false, scenarios: null, units: null, checks: null,
      scenario_counts: null, unit_counts: null, check_counts: null }
  }
  const state = input.version === 3 ? v3State(input) : input.version === 2 ? v2State(input) : v1State(input)
  return { version: input.version ?? 1, available: true, ...state,
    scenario_counts: tally(state.scenarios), unit_counts: tally(state.units), check_counts: state.checks ? tally(state.checks) : null }
}

export function buildV3CoverageSummary({ manifest, unitJournal, setupSteps, reviewWaiver }) {
  if (manifest?.coverage_contract_version !== 3) return null
  const execution = readVersionedExecutionState({ version: 3, manifest, journal: unitJournal })
  const counts = execution.unit_counts ?? {}
  const incomplete = (counts.pending ?? 0) + (counts.running ?? 0) + (counts.manual_required ?? 0)
  const failures = (counts.fail ?? 0) + (counts.blocked ?? 0) + (counts.unsupported ?? 0)
  return { version: 3, status: incomplete > 0 ? 'partial' : failures > 0 ? 'fail' : 'pass',
    counts: { source_scenarios: execution.scenarios?.length ?? null,
      browser_units: execution.units?.length ?? null, unsupported_units: counts.unsupported ?? 0,
      unit_statuses: counts, setup_steps_total: setupSteps?.total ?? 0, setup_steps_done: setupSteps?.done ?? 0 },
    review_waived: reviewWaiver != null }
}
