import { MAX_LANES } from './sessionName.mjs'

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

export function selectInventoryLaneAccounts({ users = [], runnableUnits = [], maxLanes = MAX_LANES } = {}) {
  const available = uniqueByUsername(users.filter((user) => user?.object_type === 'user'))
  const limit = Math.min(MAX_LANES, Math.max(1, maxLanes), runnableUnits.length)
  const selected = []
  const remaining = [...available]
  for (const unit of runnableUnits.slice(0, limit)) {
    const index = remaining.findIndex((user) => supports(user, unit.requiredCapabilities ?? []))
    if (index < 0) continue
    const [user] = remaining.splice(index, 1)
    selected.push(assignment(user, unit, selected.length + 1))
  }
  if (selected.length < 2) {
    return {
      mode: 'serial-fallback', effective_lane_count: 1, assignments: selected.slice(0, 1),
      fallback_reason: 'fewer than two distinct inventory users satisfy runnable-unit capabilities',
    }
  }
  return { mode: 'parallel', effective_lane_count: selected.length, assignments: selected, fallback_reason: null }
}
