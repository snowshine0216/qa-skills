// Pure: pin a retained-live consumer to its producer's account/lane. Round-robin
// must not silently assign that consumer to a different user. Occupancy-aware
// launch selection waits rather than consuming a wrong-account slot.

function isRetained(spec) {
  return spec?.requirement === 'retained_live_instance'
}

function preferredLane(spec, laneAccounts) {
  if (Number.isInteger(spec?.producerLane) && spec.producerLane >= 1) return spec.producerLane
  const account = spec?.producerAccount
  if (!account) return null
  return (laneAccounts || []).find((row) => row.username === account)?.lane ?? null
}

export function applyAccountAffinity(assignments, context) {
  const affinity = context?.affinity ?? {}
  const laneAccounts = context?.laneAccounts ?? []
  const next = (assignments || []).map((row) => ({ ...row }))
  next.forEach((row, index) => {
    const spec = affinity[row.id]
    if (!isRetained(spec)) return
    const desired = preferredLane(spec, laneAccounts)
    if (desired == null || row.lane === desired) return
    const occupant = next.findIndex((other, j) => j !== index && other.lane === desired)
    if (occupant >= 0 && !isRetained(affinity[next[occupant].id])) {
      next[occupant] = { ...next[occupant], lane: row.lane }
    }
    next[index] = { ...row, lane: desired }
  })
  return next
}

export function instanceRequirementOf(request) {
  return request?.unit?.instance_requirement ?? request?.instance_requirement ?? null
}

export function producerAccountOf(request) {
  return request?.unit?.producer_account_username ?? request?.producer_account_username ?? null
}

function occupiedAccounts(occupancy) {
  return new Set((occupancy || []).map((row) => row.account_username).filter(Boolean))
}

function freeAccounts(laneAccounts, occupancy) {
  const occupied = occupiedAccounts(occupancy)
  return new Set((laneAccounts || []).map((row) => row.username).filter((name) => name && !occupied.has(name)))
}

export function canLaunchWithAffinity(request, { occupancy, laneAccounts } = {}) {
  if (instanceRequirementOf(request) !== 'retained_live_instance') return true
  const producerAccount = producerAccountOf(request)
  if (!producerAccount) return true
  if (occupancy == null && laneAccounts == null) return true
  if (occupiedAccounts(occupancy).has(producerAccount)) return false
  if (Array.isArray(laneAccounts) && laneAccounts.length > 0) {
    return freeAccounts(laneAccounts, occupancy).has(producerAccount)
  }
  return true
}

export function selectAffinityLaunches(candidates, available, context) {
  if (available <= 0) return []
  if (context?.occupancy == null && context?.laneAccounts == null) {
    return candidates.slice(0, available)
  }
  const launches = []
  for (const candidate of candidates) {
    if (launches.length >= available) break
    if (!canLaunchWithAffinity(candidate, context)) continue
    launches.push(candidate)
  }
  return launches
}
