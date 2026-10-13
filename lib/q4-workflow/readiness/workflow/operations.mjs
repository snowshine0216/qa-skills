import { validateFrozenCutoff, validateContinuation } from '../observation/immutability.mjs'
import { exportEvidence } from '../../recovery/export.mjs'
import { validateBundle, validateOperation } from '../../recovery/contract.mjs'
import { reviewExactRevision } from '../../review/workflow.mjs'
import { appendEvidenceCorrection } from '../../review/correction.mjs'
import { validatePrerequisites, requireReadiness } from '../prerequisites/contract.mjs'
import { validateObservation, bindInventory } from '../observation/contract.mjs'
import { projectObservation } from '../observation/cutoff.mjs'
import { readReadiness } from './read.mjs'
import { persist, guarded } from './persistence.mjs'
import { reviewFailure } from '../../review/failure.mjs'

export function validatePayload(snapshot, kind, id) {
  requireReadiness(snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot) && snapshot.id === id)
  if (kind === 'readiness-register') return validatePrerequisites(snapshot)
  requireReadiness(kind === 'observation-register')
  validateObservation(snapshot)
  projectObservation(snapshot)
  validateFrozenCutoff(snapshot)
  return structuredClone(snapshot)
}
export function exportReadiness(request) {
  try {
    validateOperation(request)
    validatePayload(request.append?.payload, request.append?.kind, request.append?.id)
    return exportEvidence(request)
  } catch (error) { return reviewFailure(error) }
}
export function importReadiness(request, dependencies = {}) {
  return guarded(async () => {
    validateOperation(request)
    requireReadiness(Boolean(request.append) !== Boolean(request.bundle))
    const append = request.append ?? validateBundle(request.bundle)
    validatePayload(append.payload, append.kind, append.id)
    if (append.kind === 'observation-register') {
      await bindInventory(append.payload, dependencies)
      if (!dependencies.store?.read) throw new Error('MISSING_DEPENDENCY')
      const previous = await dependencies.store.read(append.id)
      if (previous) validateContinuation(previous.history.findLast(item => !item.snapshot.reviewOperation)?.snapshot ?? previous.snapshot, append.payload)
    }
    return persist({ apiVersion: request.apiVersion, permitted: request.permitted, append }, dependencies, readReadiness)
  })
}
export function reviewReadiness(request, dependencies = {}) {
  return guarded(async () => {
    const current = await readReadiness({ id: request.id, ...(request.currentSources === undefined ? {} : { currentSources: request.currentSources }) }, dependencies)
    if (current.exitCode !== 0) return current
    if (current.sourceReconciliation.state === 'required') throw new Error('STALE_EVIDENCE')
    const reviewed = await reviewExactRevision(request, dependencies)
    return reviewed.exitCode !== 0 ? reviewed : readReadiness({ id: request.id, ...(request.currentSources === undefined ? {} : { currentSources: request.currentSources }) }, dependencies)
  })
}
export function correctReadiness(request, dependencies = {}) {
  return guarded(async () => {
    const current = await readReadiness({ id: request.id }, dependencies)
    if (current.exitCode !== 0) return current
    const allowed = current.snapshot.domainVersion === 'q4-readiness/v1' ? ['gates', 'sources', 'asOf', 'checkpoints'] : ['sources', 'asOf']
    requireReadiness(request.changes && Object.keys(request.changes).every(key => allowed.includes(key)))
    const kind = current.snapshot.domainVersion === 'q4-readiness/v1' ? 'readiness-register' : 'observation-register'
    const result = await appendEvidenceCorrection(request, { ...dependencies,
      normalizeCorrection: (_, candidate) => validatePayload(candidate, kind, request.id) })
    return result.exitCode !== 0 ? result : readReadiness({ id: request.id }, dependencies)
  })
}
