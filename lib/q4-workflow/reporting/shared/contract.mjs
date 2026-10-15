import { assertJsonValue } from '../../evidence/values.mjs'
import { assertSafeContent, safeId } from '../../evidence/safety.mjs'
import { actualInstant, meaningful } from '../../review/contract.mjs'

export const requireReport = (condition, code = 'INVALID_REPORT') => { if (!condition) throw new Error(code) }
export function validateReference(ref) {
  requireReport(ref && meaningful(ref.revisionId) && /^[a-f0-9]{64}$/.test(ref.digest))
  safeId(ref.id)
}
export function validateRequest(request) {
  assertJsonValue(request); assertSafeContent(request)
  requireReport(request?.apiVersion === 'q4-workflow/v1' && request.permitted === true)
  safeId(request.id)
  requireReport([request.sourceKey, request.actor].every(meaningful) && actualInstant(request.preparedAt))
  requireReport(request.expectedRevision === null || meaningful(request.expectedRevision))
  requireReport(request.changeKind === undefined || ['correction', 'addendum'].includes(request.changeKind))
  requireReport(Array.isArray(request.sourceRefs))
  validateReference(request.inventoryRef)
  request.sourceRefs.forEach(validateReference)
  requireReport(new Set([request.inventoryRef.id, ...request.sourceRefs.map(ref => ref.id)]).size === request.sourceRefs.length + 1)
}

export function validateAdoption(request) {
  assertJsonValue(request); assertSafeContent(request)
  requireReport(request?.apiVersion === 'q4-workflow/v1' && request.permitted === true)
  safeId(request.id)
  requireReport([request.expectedRevision, request.sourceKey, request.actor].every(meaningful) && actualInstant(request.adoptedAt))
  const origin = request.authored?.origin
  requireReport(origin && ['supplied', 'agent-authored'].includes(origin.kind) &&
    [origin.actor, origin.provenance].every(meaningful) && actualInstant(origin.actualAt) &&
    Date.parse(origin.actualAt) <= Date.parse(request.adoptedAt), 'INVALID_AUTHORING_ORIGIN')
}
