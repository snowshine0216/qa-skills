import { hasRequiredLibraryPolicy } from '../environment/libraryExecutionPolicy.mjs'
import { isLibraryExecutionUnit, selectRequiredLibraryUnits } from '../browser-session/requiredLibraryScheduling.mjs'
import { selectEligibleUnits } from '../coverage-contract/eligibility.mjs'
import { laneSessionNames } from '../browser-session/sessionName.mjs'

export function planBatchSlotFill({ runDir, testable, evaluate, lanePlan, activeUnitIds, priorRecord, envInfo, coverageManifest }) {
  const activeIds = new Set(activeUnitIds)
  const activeRequests = (priorRecord?.requests || []).filter((request) => activeIds.has(request.unit_id))
  const availableSlots = Math.max(0, lanePlan.lanes - activeRequests.length)
  const required = hasRequiredLibraryPolicy(envInfo)
  const { selected: eligible, blocked } = selectEligibleUnits({
    candidates: testable.filter((unit) => !activeIds.has(unit.id)), evaluate, limit: required ? testable.length : availableSlots,
  })
  const selected = required ? selectRequiredLibraryUnits(eligible, {
    active: testable.filter((unit) => activeIds.has(unit.id)), manifest: coverageManifest, limit: availableSlots,
  }) : eligible
  const parallel = lanePlan.lanes > 1 && (selected.length > 0 || activeRequests.length > 0)
  const occupied = new Set(activeRequests.map((request) => request.lane).filter(Boolean))
  const libraryRound = required && [...selected, ...testable.filter((unit) => activeIds.has(unit.id))]
    .some((unit) => isLibraryExecutionUnit(unit, coverageManifest))
  const laneSessions = libraryRound ? laneSessionNames(runDir, 5) : parallel
    ? laneSessionNames(runDir, lanePlan.lanes).filter((session) => !occupied.has(session)).slice(0, selected.length)
    : []
  return { activeRequests, selected, blocked, parallel, laneSessions }
}
