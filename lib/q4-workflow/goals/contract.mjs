import { assertJsonValue } from '../evidence/values.mjs'
import { assertSafeContent } from '../evidence/safety.mjs'
import { requireValue, object, texts, fact, unique, meaningful, actualInstant, safeId, sourcedValue } from './values.mjs'
import { AUTHORITY_VERSIONS } from './catalog.mjs'
import { validateMeasures } from './measures.mjs'
import { validateInventoryGoal } from './inventory.mjs'

export function validateSnapshot(snapshot) {
  assertJsonValue(snapshot); assertSafeContent(snapshot); object(snapshot)
  requireValue(snapshot.domainVersion === 'q4-goals/v1' && actualInstant(snapshot.asOf))
  safeId(snapshot.inventoryId)
  requireValue(snapshot.review?.state === 'pending' && !Object.hasOwn(snapshot, 'reviewOperation'))
  requireValue(Array.isArray(snapshot.authorities) && snapshot.authorities.length === AUTHORITY_VERSIONS.length)
  requireValue(new Set(snapshot.authorities.map(ref => ref.url)).size === AUTHORITY_VERSIONS.length)
  snapshot.authorities.forEach(ref => {
    requireValue(['utf8-trim', 'raw-bytes'].includes(ref.hashNormalization))
    requireValue(AUTHORITY_VERSIONS.some(accepted => accepted.url === ref.url) && /^[a-f0-9]{64}$/.test(ref.sha256) && meaningful(ref.version))
  })
  unique(snapshot.sources, 'sourceId')
  snapshot.sources.forEach(validateSource)
  unique(snapshot.goals)
  requireValue(snapshot.goals.length === 6)
  snapshot.goals.forEach(goal => {
    validateInventoryGoal(goal, snapshot.sources)
    validateMeasures(goal, snapshot.sources, snapshot.authorities)
  })
  return structuredClone(snapshot)
}
export function validateSource(source) {
  requireValue([source.kind, source.owner, source.scope].every(meaningful))
  sourcedValue(source.asOf, actualInstant)
  sourcedValue(source.version, meaningful)
  sourcedValue(source.sha256, value => /^[a-f0-9]{64}$/.test(value))
  requireValue(actualInstant(source.extractedAt))
  requireValue(['complete', 'partial', 'denied', 'unavailable', 'failed', 'not-read', 'not-applicable'].includes(source.status))
  object(source.coverage); texts(source.coverage.omissions)
  requireValue(['complete', 'partial', 'unknown', 'not-applicable'].includes(source.coverage.state))
  fact(source.principal); object(source.fieldAuthority)
  requireValue(Array.isArray(source.evidence))
}
export function validateImport(request) {
  assertJsonValue(request); assertSafeContent(request); object(request)
  requireValue(Object.hasOwn(request, 'append') !== Object.hasOwn(request, 'bundle'))
  const record = request.append ?? request.bundle
  const snapshot = request.append ? record.payload : record.snapshot
  requireValue(record?.kind === 'goal-inventory' && record.id === snapshot?.inventoryId)
  validateSnapshot(snapshot)
}

export function validateRead(request) {
  assertJsonValue(request); assertSafeContent(request); object(request)
  requireValue(Object.hasOwn(request, 'id'))
  safeId(request.id)
  if (Object.hasOwn(request, 'apiVersion')) requireValue(request.apiVersion === 'q4-workflow/v1')
}
