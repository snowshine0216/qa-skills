import { hasRequiredLibraryPolicy, librarySetupBlocked } from '../environment/libraryExecutionPolicy.mjs'
import { isLibraryExecutionUnit, requiredLibraryLane, selectRequiredLibraryUnits } from '../browser-session/requiredLibraryScheduling.mjs'
import { advanceDispatchPool } from '../dispatch-control/advanceDispatchPool.mjs'
import { laneSessionNames } from '../browser-session/sessionName.mjs'
import { resolveLaneCount } from '../environment/envParser.mjs'
import { projectProducerAccounts } from './producerAccountProjection.mjs'

const identity = (event) => event.id ?? event.scenario_id

function activeScenarioStarts(events) {
  const active = new Map()
  for (const event of events) {
    const id = identity(event)
    if (event.kind === 'scenario_start') active.set(id, event)
    if ((event.kind === 'scenario_end' || event.kind === 'scenario_attempt_stalled')
        && active.get(id)?.attempt === event.attempt) active.delete(id)
  }
  return [...active.values()]
}

export const resolveV3LaneLimit = (env) => resolveLaneCount(env)

function poolDecision({
  selected, events, laneLimit, occupancy, laneAccounts,
  last_progress_or_spawn_at, now, outstanding, unmet_artifact_ids,
}) {
  const sourceEvents = Array.isArray(events) ? events : []
  const activeStarts = activeScenarioStarts(sourceEvents)
  const selectedIds = new Set((selected || []).map((unit) => unit.id))
  const activeRequests = activeStarts
    .filter((event) => !selectedIds.has(identity(event)))
    .map((event) => ({ unit_id: identity(event), generation: event.attempt, unit: { id: identity(event) } }))
  const pendingRequests = (selected || []).map((unit) => ({ unit_id: unit.id, generation: 1, unit }))
  return advanceDispatchPool({
    requests: [...activeRequests, ...pendingRequests], events: sourceEvents, observations: {}, laneLimit,
    occupancy, laneAccounts, last_progress_or_spawn_at, now, outstanding, unmet_artifact_ids,
  })
}

export function selectV3PoolLaunches(input) {
  return poolDecision(input).launches.map((request) => request.unit).filter(Boolean)
}

const dispatchFor = (dispatches, event) => (dispatches || []).find((record) => (
  record.unit_id === identity(event) && record.generation === event.attempt
))

const scenarioFor = (scenarios, id) => (scenarios || []).find((scenario) => scenario.id === id) ?? { id }

function occupancyFromActive(active, dispatches) {
  return (active || []).flatMap((event) => {
    const username = dispatchFor(dispatches, event)?.account_username
    if (typeof username !== 'string' || username.trim() === '') return []
    return [{ unit_id: identity(event), account_username: username }]
  })
}

function accountReservations(assignments, active, menu) {
  return assignments.map((record, index) => {
    if (typeof record.account_username !== 'string' || record.account_username.trim() === '') {
      throw new Error(`coverage-contract v3 active dispatch ${identity(active[index])} is missing authenticated account identity`)
    }
    return {
      lane: menu.indexOf(record.session) + 1,
      unit_id: identity(active[index]),
      username: record.account_username,
    }
  })
}

function inventoryUnitsByLane({ menu, active, assignments, scenarios, free, launches }) {
  const unitsBySession = new Map([
    ...active.map((event, index) => [
      assignments[index].session, scenarioFor(scenarios, identity(event)),
    ]),
    ...free.map((session, index) => [session, launches[index]]),
  ])
  return menu.map((session) => unitsBySession.get(session) ?? null)
}

export function planV3PoolLaunches({
  runDir, selected, scenarios, events, dispatches, laneLimit, laneAccounts, manifest, envInfo,
  last_progress_or_spawn_at, now, outstanding, unmet_artifact_ids,
}) {
  const sourceEvents = Array.isArray(events) ? events : []
  const active = activeScenarioStarts(sourceEvents)
  const occupancy = occupancyFromActive(active, dispatches)
  const projected = projectProducerAccounts(selected, manifest, sourceEvents)
  const required = hasRequiredLibraryPolicy(envInfo)
  const activeUnits = active.map((event) => scenarioFor(scenarios, identity(event)))
  const eligible = required ? selectRequiredLibraryUnits(projected, { active: activeUnits, manifest }) : projected
  const decision = poolDecision({
    selected: eligible, events: sourceEvents, laneLimit, occupancy, laneAccounts,
    last_progress_or_spawn_at, now, outstanding, unmet_artifact_ids,
  })
  const launches = decision.launches.map((request) => request.unit).filter(Boolean)
  const libraryRound = required && [...activeUnits, ...launches].some((unit) => isLibraryExecutionUnit(unit, manifest))
  if (libraryRound) return requiredPoolPlan({ runDir, active, dispatches, launches, activeUnits, manifest, wait: decision.wait })
  if (active.length === 0 || laneLimit <= 1) {
    return {
      launches, laneSessions: null, laneNumbers: null, inventoryUnits: launches, reservations: [],
      wait: decision.wait,
    }
  }
  const assignments = active.map((event) => dispatchFor(dispatches, event))
  if (assignments.some((record) => !record?.session)) {
    return { launches: [], laneSessions: [], laneNumbers: [], inventoryUnits: [], wait: decision.wait }
  }
  const menu = laneSessionNames(runDir, laneLimit)
  const reservations = accountReservations(assignments, active, menu)
  const occupied = new Set(assignments.map((record) => record.session))
  const free = menu.filter((session) => !occupied.has(session)).slice(0, launches.length)
  const assignedLaunches = launches.slice(0, free.length)
  const laneNumbers = free.map((session) => menu.indexOf(session) + 1)
  const inventoryUnits = inventoryUnitsByLane({
    menu, active, assignments, scenarios, free, launches: assignedLaunches,
  })
  return {
    launches: assignedLaunches, laneSessions: free, laneNumbers, inventoryUnits, reservations,
    wait: decision.wait,
  }
}

function requiredPoolPlan({ runDir, active, dispatches, launches, activeUnits, manifest, wait }) {
    const menu = laneSessionNames(runDir, 5)
    const assignments = active.map((event) => dispatchFor(dispatches, event))
    if (assignments.some((row) => !row?.session || !menu.includes(row.session))) {
      throw librarySetupBlocked({ code: 'REQUIRED_LIBRARY_ACTIVE_ACCOUNT', detail: 'active dispatch lacks an assigned lane identity' })
    }
    const reservations = accountReservations(assignments, active, menu)
    const laneNumbers = launches.map((unit) => requiredLibraryLane(unit, manifest))
    return { launches, laneNumbers, laneSessions: laneNumbers.map((lane) => menu[lane - 1]),
      reservations, inventoryUnits: menu.map((_session, index) => [...activeUnits, ...launches]
        .find((unit) => requiredLibraryLane(unit, manifest) === index + 1) ?? null), wait }
}
