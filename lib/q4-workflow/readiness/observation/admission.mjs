import { actualInstant, meaningful } from '../../review/contract.mjs'
import { requireReadiness } from '../prerequisites/contract.mjs'

export function eligibility(unit) {
  if (unit.membership.state === 'known' && unit.membership.value === false || unit.applicability.state === 'known' && unit.applicability.value === false) return 'ineligible'
  return unit.membership.state === 'known' && unit.membership.value === true && unit.applicability.state === 'known' && unit.applicability.value === true ? 'eligible' : 'unknown'
}
export function inventoryGaps(binding) {
  return [...binding.population.sourceIds.flatMap(id => {
    const source = binding.sources.find(item => item.sourceId === id)
    return !source || source.kind === 'fc-capture' || source.status !== 'complete' || source.coverage.state !== 'complete' ? ['inventory-source-gap:' + id] : []
  }), ...(binding.population.completeness === 'complete' ? [] : ['inventory-incomplete']), ...binding.population.unknownMembership,
    ...binding.population.omissions, ...binding.units.flatMap(unit => eligibility(unit) === 'unknown' || !unit.underlyingWorkId ? ['inventory-eligibility-or-identity-unknown:' + unit.id] : [])]
}
export function validateAdmission(snapshot, event, admitted) {
  requireReadiness(event.type === 'admission' && actualInstant(event.actualAt) && meaningful(event.reason))
  const binding = snapshot.inventoryBinding, unit = binding.units.find(item => item.id === event.unitId)
  requireReadiness(unit && unit.sourceIds.includes(event.sourceId) && inventoryGaps(binding).length === 0)
  ;['attempts', 'rootPRs', 'resources', 'omissions', 'outstanding'].forEach(key => requireReadiness(Array.isArray(event[key])))
  if (eligibility(unit) === 'ineligible') return { unitId: unit.id, eligible: false, reason: event.reason, actualAt: event.actualAt }
  const workId = unit.underlyingWorkId
  const existing = admitted.find(item => item.workId === workId)
  if (existing) return null
  const next = binding.units.find(item => eligibility(item) === 'eligible' && !admitted.some(entry => entry.workId === item.underlyingWorkId))
  requireReadiness(next.id === unit.id && admitted.length < 5)
  return { unitId: unit.id, workId, actualAt: event.actualAt, reason: event.reason }
}
