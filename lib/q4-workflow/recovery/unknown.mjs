import { digestValue } from '../evidence/codec.mjs'
import { actualInstant, meaningful } from '../review/contract.mjs'
import { exportEvidence } from './export.mjs'
import { recoveryFailure } from './failure.mjs'

export function reconcileUnknown(request, current) {
  if (current || request.bundle.snapshot.resume) throw new Error('IDENTITY_CONFLICT')
  const binding = digestValue({ bundle: request.bundle, candidates: request.candidates ?? [], current: null })
  if (!request.resolution) return { ...recoveryFailure(new Error('LINEAGE_UNVERIFIED')),
    reconciliation: { required: true, binding, currentRevision: null, candidates: request.candidates ?? [] } }
  const resolution = request.resolution
  if (resolution.binding !== binding) throw new Error('STALE_RECONCILIATION')
  if (resolution.action !== 'new-work' || ![resolution.actor, resolution.reason, resolution.source].every(meaningful) ||
    !actualInstant(resolution.recordedAt)) throw new Error('INVALID_CONTRACT')
  const bundle = request.bundle
  const result = exportEvidence({ apiVersion: request.apiVersion, permitted: true, append: { id: bundle.id, kind: bundle.kind,
    expectedRevision: null, sourceKey: bundle.sourceKey, actor: bundle.actor, recordedAt: bundle.recordedAt, payload: bundle.snapshot } })
  return { ...result, status: result.exitCode === 0 ? 'ready-to-import' : result.status,
    reconciliation: { ...structuredClone(resolution), required: false } }
}
