import { readGoalEvidence } from '../../goals/api.mjs'
import { requireReport } from './contract.mjs'
import { readReviewedEvidence } from '../../review/workflow.mjs'
import { projectVerdict } from '../../../../skills/fix-confirmation/scripts/lib/domains/confirmation/verdict.mjs'

export async function readInventory(reference, dependencies) {
  const saved = await dependencies.store.read(reference.id, { revision: reference.revisionId })
  requireReport(saved?.digest === reference.digest, 'STALE_EVIDENCE')
  const inventory = await readGoalEvidence({ id: reference.id, revision: reference.revisionId }, dependencies)
  requireReport(inventory.exitCode === 0, inventory.error ?? 'INVALID_REPORT_SOURCE')
  return inventory
}

export async function readSources(references, dependencies) {
  return Promise.all(references.map(async ref => {
    const saved = await dependencies.store.read(ref.id, { revision: ref.revisionId })
    requireReport(saved?.digest === ref.digest, 'STALE_EVIDENCE')
    const confirmationPolicy = saved.kind === 'fc-work' ? snapshot => projectVerdict(snapshot) === 'confirmed' : undefined
    const result = await readReviewedEvidence(ref.id, { ...dependencies, confirmationPolicy, revision: ref.revisionId })
    requireReport(result.exitCode === 0, result.error ?? 'INVALID_REPORT_SOURCE')
    return { ...result, kind: saved.kind, recordedAt: saved.recordedAt,
      binding: { ...ref, kind: saved.kind, resultRevisionId: result.resultRevisionId, resultDigest: result.digest,
        review: result.review, evidenceBindings: result.integrity.bindings } }
  }))
}
