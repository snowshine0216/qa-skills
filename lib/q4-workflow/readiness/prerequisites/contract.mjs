import { assertJsonValue } from '../../evidence/values.mjs'
import { assertSafeContent, safeId } from '../../evidence/safety.mjs'
import { actualInstant, meaningful } from '../../review/contract.mjs'
import { validateSource } from '../../goals/contract.mjs'
import { fact } from '../../goals/values.mjs'

export function requireReadiness(condition) {
  if (!condition) throw new Error('INVALID_READINESS')
}
export function validateBase(snapshot) {
  assertJsonValue(snapshot); assertSafeContent(snapshot); safeId(snapshot.id)
  requireReadiness(snapshot.mode === 'offline' && snapshot.hypothetical === true && meaningful(snapshot.scope) && actualInstant(snapshot.asOf))
  requireReadiness(snapshot.review?.state === 'pending' && !Object.hasOwn(snapshot, 'reviewOperation'))
  requireReadiness(Array.isArray(snapshot.sources) && new Set(snapshot.sources.map(item => item.sourceId)).size === snapshot.sources.length)
  snapshot.sources.forEach(validateSource)
}
export function validatePrerequisites(snapshot) {
  validateBase(snapshot)
  requireReadiness(snapshot.domainVersion === 'q4-readiness/v1' && Array.isArray(snapshot.gates))
  requireReadiness(new Set(snapshot.gates.map(gate => gate.id)).size === snapshot.gates.length)
  snapshot.gates.forEach(gate => validateGate(gate, snapshot))
  requireReadiness(snapshot.requiredGroups && Object.keys(snapshot.requiredGroups).sort().join() === 'comparison,prospectiveFC')
  Object.values(snapshot.requiredGroups).forEach(ids => requireReadiness(Array.isArray(ids) && ids.length > 0 &&
    new Set(ids).size === ids.length && ids.every(id => snapshot.gates.some(gate => gate.id === id))))
  requireReadiness(Array.isArray(snapshot.checkpoints))
  snapshot.checkpoints.forEach(checkpoint => {
    requireReadiness(['2026-10-16', '2026-10-23', '2026-10-30'].includes(checkpoint.date))
    ;['completedGates', 'blockers', 'displacedWork'].forEach(key => requireReadiness(Array.isArray(checkpoint[key])))
    requireReadiness(checkpoint.completedGates.every(id => snapshot.gates.some(gate => gate.id === id)))
    fact(checkpoint.revisedForecast)
  })
  return structuredClone(snapshot)
}
function validateGate(gate, snapshot) {
  safeId(gate.id)
  requireReadiness([gate.ownerRole, gate.scope, gate.requiredReceipt].every(meaningful) && actualInstant(gate.asOf))
  requireReadiness(['planned', 'verified', 'blocked', 'unknown', 'deferred'].includes(gate.status))
  requireReadiness(Array.isArray(gate.gaps) && Array.isArray(gate.dependencies) && Array.isArray(gate.sourceIds))
  requireReadiness(gate.sourceIds.length > 0 && gate.sourceIds.every(id => snapshot.sources.some(source => source.sourceId === id)))
  fact(gate.forecast)
}
