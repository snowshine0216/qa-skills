import { digestValue } from '../evidence/codec.mjs'
import { actualInstant, meaningful } from '../review/contract.mjs'
import { safeId } from '../evidence/safety.mjs'

export function validateCandidates(candidates) {
  if (!Array.isArray(candidates)) throw new Error('INVALID_CONTRACT')
  candidates.forEach(candidate => {
    safeId(candidate.id)
    if (!meaningful(candidate.source) || !meaningful(candidate.reason)) throw new Error('INVALID_CONTRACT')
  })
}

export function duplicateDecision(request, current) {
  const candidates = request.candidates ?? []
  validateCandidates(candidates)
  if (current || !candidates.length) return null
  const binding = digestValue({ bundle: request.bundle, candidates })
  const resolution = request.resolution
  if (!resolution) return { required: true, binding, candidates: structuredClone(candidates) }
  if (resolution.binding !== binding) throw new Error('STALE_RECONCILIATION')
  if (resolution.action !== 'keep-separate' || ![resolution.actor, resolution.source, resolution.reason].every(meaningful) ||
    !actualInstant(resolution.recordedAt)) throw new Error('INVALID_CONTRACT')
  return { ...structuredClone(resolution), required: false, candidates: structuredClone(candidates) }
}
