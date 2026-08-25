import { MAX_LANES } from './sessionName.mjs'
import { assertValidLaneReservations } from './laneReservationValidation.mjs'

const uniqueByUsername = (users) => {
  const seen = new Set()
  return users.filter((user) => {
    const key = String(user.username ?? user.name ?? '').trim().toLowerCase()
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

const supports = (user, required = []) => {
  const capabilities = new Set(user.capabilities ?? [])
  return capabilities.has('login') && required.every((capability) => capabilities.has(capability))
}

const assignment = (user, unit, lane) => ({
  lane,
  unit_id: unit.id,
  username: user.username ?? user.name,
  object_id: user.object_id ?? null,
  capabilities: [...(user.capabilities ?? [])],
  plan_fixture: user.plan_fixture ?? null,
})

const normalizedUsername = (value) => String(value ?? '').trim().toLowerCase()

function reservedAssignments({ reservations, units, users }) {
  const selected = new Map()
  const reservedUsers = new Set()
  for (const reservation of reservations) {
    const unit = units[reservation.lane - 1]
    const username = normalizedUsername(reservation.username)
    const user = users.find((candidate) => normalizedUsername(candidate.username ?? candidate.name) === username)
    if (!unit || unit.id !== reservation.unit_id || !user || !supports(user, unit.requiredCapabilities)) return null
    if (selected.has(reservation.lane) || reservedUsers.has(username)) return null
    selected.set(reservation.lane, assignment(user, unit, reservation.lane))
    reservedUsers.add(username)
  }
  return { selected, reservedUsers }
}

export function selectInventoryLaneAccounts({
  users = [], runnableUnits = [], reservations = [], maxLanes = MAX_LANES,
} = {}) {
  assertValidLaneReservations({ reservations, runnableUnits, maxLanes })
  const available = uniqueByUsername(users.filter((user) => user?.object_type === 'user'))
  const limit = Math.min(MAX_LANES, Math.max(1, maxLanes), runnableUnits.length)
  const units = runnableUnits.slice(0, limit)
  const reserved = reservedAssignments({ reservations, units, users: available })
  if (!reserved) {
    return {
      mode: 'serial-fallback', effective_lane_count: 1, assignments: [],
      fallback_reason: 'inventory account reservation does not match its active lane and unit',
    }
  }
  const remaining = available.filter((user) => !reserved.reservedUsers.has(normalizedUsername(user.username ?? user.name)))
  for (const [laneIndex, unit] of units.entries()) {
    const lane = laneIndex + 1
    if (!unit || reserved.selected.has(lane)) continue
    const index = remaining.findIndex((user) => supports(user, unit.requiredCapabilities ?? []))
    if (index < 0) continue
    const [user] = remaining.splice(index, 1)
    reserved.selected.set(lane, assignment(user, unit, lane))
  }
  const selected = [...reserved.selected.values()].sort((left, right) => left.lane - right.lane)
  if (selected.length < 2) {
    return {
      mode: 'serial-fallback', effective_lane_count: 1, assignments: selected.slice(0, 1),
      fallback_reason: 'fewer than two distinct inventory users satisfy runnable-unit capabilities',
    }
  }
  const laneSpan = selected[selected.length - 1].lane
  return { mode: 'parallel', effective_lane_count: laneSpan, assignments: selected, fallback_reason: null }
}
