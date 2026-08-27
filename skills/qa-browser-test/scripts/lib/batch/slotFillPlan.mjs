import { selectEligibleUnits } from '../coverage-contract/eligibility.mjs'
import { laneSessionNames } from '../browser-session/sessionName.mjs'

export function planBatchSlotFill({ runDir, testable, evaluate, lanePlan, activeUnitIds, priorRecord }) {
  const activeIds = new Set(activeUnitIds)
  const activeRequests = (priorRecord?.requests || []).filter((request) => activeIds.has(request.unit_id))
  const availableSlots = Math.max(0, lanePlan.lanes - activeRequests.length)
  const { selected, blocked } = selectEligibleUnits({
    candidates: testable.filter((unit) => !activeIds.has(unit.id)), evaluate, limit: availableSlots,
  })
  const parallel = lanePlan.lanes > 1 && (selected.length > 0 || activeRequests.length > 0)
  const occupied = new Set(activeRequests.map((request) => request.lane).filter(Boolean))
  const laneSessions = parallel
    ? laneSessionNames(runDir, lanePlan.lanes).filter((session) => !occupied.has(session)).slice(0, selected.length)
    : []
  return { activeRequests, selected, blocked, parallel, laneSessions }
}
