// Pure: resolve the username a producer ran as. Dispatch ledger first, then
// lane_auth.json × a session recorded on that unit's start/dispatch. Username
// only — never a password, never QA_LIBRARY_DEFAULT_USER.

import { resolveInstanceRequirement } from './instanceRequirement.mjs'

function nonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '' ? value : null
}

function sessionsForUnit(unitId, { dispatches = [], events = [] } = {}) {
  const fromDispatch = (dispatches || [])
    .filter((record) => record.unit_id === unitId)
    .flatMap((record) => [record.session, record.lane_session])
  const fromEvents = (events || [])
    .filter((event) => event.unit_id === unitId || event.id === unitId || event.scenario_id === unitId)
    .flatMap((event) => [event.session, event.lane_session])
  return new Set([...fromDispatch, ...fromEvents].filter(nonEmptyString))
}

export function resolveProducerAccountUsername({
  unitId, dispatches = [], laneAuth = null, events = [],
} = {}) {
  const fromDispatch = (dispatches || [])
    .filter((record) => record.unit_id === unitId)
    .map((record) => record.account_username)
    .find(nonEmptyString)
  if (fromDispatch) return fromDispatch
  const sessions = sessionsForUnit(unitId, { dispatches, events })
  const lane = (laneAuth?.lanes || []).find((row) => sessions.has(row.session) && nonEmptyString(row.user))
  return lane?.user ?? null
}

export function laneAccountsFromAuth(laneAuth) {
  if (!Array.isArray(laneAuth?.lanes)) return undefined
  const rows = laneAuth.lanes
    .map((row) => ({ lane: row.lane, username: row.user ?? row.username }))
    .filter((row) => Number.isInteger(row.lane) && nonEmptyString(row.username))
  return rows.length > 0 ? rows : undefined
}

function instanceStateFromResult(result) {
  if (result?.instance_state && typeof result.instance_state === 'object') return result.instance_state
  const chips = result?.observations?.viewFilterChips ?? result?.observations?.filterChips
  return Array.isArray(chips) ? { viewFilterChips: chips } : null
}

function producerUnitOf(manifest, unitId) {
  return (manifest?.execution_units || []).find((unit) => (unit.id ?? unit.unit_id) === unitId) ?? {}
}

export function liveProducerIdentityInput({ manifest, unitId, accountUsername, result } = {}) {
  const unit = producerUnitOf(manifest, unitId)
  const checks = (manifest?.checks || []).filter((check) => check.unit_id === unitId)
  const fromUnit = unit.fixture ?? unit.fixture_id ?? unit.fixture_name ?? null
  const fromCheck = checks.find((check) => typeof check.fixture_name === 'string')?.fixture_name ?? null
  return {
    fixtureOid: fromUnit ?? fromCheck ?? null,
    accountUsername: accountUsername ?? null,
    requirement: resolveInstanceRequirement({ ...unit, checks }),
    instanceState: instanceStateFromResult(result),
  }
}
