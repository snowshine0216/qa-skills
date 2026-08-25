import { advanceDispatchPool } from '../dispatch-control/advanceDispatchPool.mjs'
import { resolveLaneCount } from '../environment/envParser.mjs'

const dependenciesOf = (item) => {
  const declared = Array.isArray(item.depends_on)
    ? item.depends_on
    : (typeof item.depends_on === 'string' && item.depends_on ? [item.depends_on] : [])
  return [...new Set([...declared, ...(item.parent ? [item.parent] : [])])]
}

const isRetry = (item) => item.retry === true || (Number.isInteger(item.attempt) && item.attempt > 1)

const unitIdOf = (item) => item.id ?? item.name
const poolRequest = (unit) => ({ unit_id: unitIdOf(unit), generation: unit.attempt ?? 1, unit })

export const resolveObjectLaneLimit = (env) => env?.QA_BROWSER_PARALLEL === 'false'
  ? 1
  : resolveLaneCount(env)

function dependencyState(items, created, active) {
  const blocked = items.flatMap((item) => {
    const unmet = dependenciesOf(item).filter((id) => !created.has(id))
    return unmet.length > 0 ? [{ item, reason: 'DEPENDENCY_UNMET', unmet }] : []
  })
  const blockedIds = new Set(blocked.map(({ item }) => unitIdOf(item)))
  const eligible = items.filter((item) => !active.has(unitIdOf(item)) && !blockedIds.has(unitIdOf(item)))
  return { blocked, eligible }
}

function planRetry(retry, eligible, dependencyBlocked, active, priorSessions) {
  const otherBlocked = eligible.filter((item) => item !== retry).map((item) => ({ item, reason: 'SERIAL_RETRY' }))
  if (active.size > 0) {
    return {
      serialMatrix: false, launches: [],
      blocked: [...dependencyBlocked, { item: retry, reason: 'SERIAL_RETRY_ACTIVE' }, ...otherBlocked], laneAssignments: {},
    }
  }
  const pool = advanceDispatchPool({ requests: [poolRequest(retry)], events: [], observations: {}, laneLimit: 1 })
  return {
    serialMatrix: false,
    launches: pool.launches.map(({ unit }) => unit),
    blocked: [...dependencyBlocked, ...otherBlocked],
    laneAssignments: objectLane(priorSessions?.[unitIdOf(retry)])
      ? { [unitIdOf(retry)]: objectLane(priorSessions[unitIdOf(retry)]) }
      : {},
  }
}

const objectLane = (session) => Number(String(session ?? '').match(/-o([1-5])$/)?.[1]) || null

function assignFreeLanes(launches, active, activeSessions, laneLimit) {
  const browserLaunches = launches.filter((unit) => unit.kind !== 'standalone_file')
  if (browserLaunches.length === 0 || laneLimit <= 1) return {}
  const activeBrowser = [...active].filter((id) => Boolean(activeSessions?.[id]))
  if (browserLaunches.length === 1 && active.size === 0 && launches.length === 1) return {}
  const known = activeBrowser.map((id) => objectLane(activeSessions?.[id]))
  const occupied = known.some((lane) => lane === null)
    ? new Set(Array.from({ length: laneLimit }, (_, index) => index + 1))
    : new Set(known)
  const free = Array.from({ length: laneLimit }, (_, index) => index + 1)
    .filter((lane) => !occupied.has(lane))
  return Object.fromEntries(browserLaunches.map((unit, index) => [unitIdOf(unit), free[index]]).filter(([, lane]) => lane))
}

function planIndependent(eligible, active, activeSessions, laneLimit, dependencyBlocked) {
  const eligibleIds = new Set(eligible.map(unitIdOf))
  const activeRequests = [...active]
    .filter((id) => !eligibleIds.has(id))
    .map((id) => poolRequest({ id }))
  const events = [...active].map((id) => ({ kind: 'object_start', id, object_name: id, attempt: 1 }))
  const observations = Object.fromEntries([...active].map((id) => [id, { kind: 'missing' }]))
  const pool = advanceDispatchPool({
    requests: [...activeRequests, ...eligible.map(poolRequest)], events, observations, laneLimit,
  })
  const launches = pool.launches.map(({ unit }) => unit).filter((unit) => eligible.includes(unit))
  return {
    serialMatrix: false,
    launches,
    blocked: dependencyBlocked,
    laneAssignments: assignFreeLanes(launches, active, activeSessions, laneLimit),
  }
}

export function planObjectDispatch({ pending, createdIds, activeIds, activeSessions = {}, priorSessions = {}, laneLimit, matrixActive }) {
  const items = Array.isArray(pending) ? pending : []
  if (matrixActive) {
    return {
      serialMatrix: true, launches: [],
      blocked: items.map((item) => ({ item, reason: 'MATRIX_SERIAL' })),
      laneAssignments: {},
    }
  }

  const created = new Set(createdIds || [])
  const active = new Set(activeIds || [])
  const { blocked, eligible } = dependencyState(items, created, active)
  const retry = eligible.find(isRetry)
  return retry
    ? planRetry(retry, eligible, blocked, active, priorSessions)
    : planIndependent(eligible, active, activeSessions, laneLimit, blocked)
}
