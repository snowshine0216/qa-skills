import { validateOperation, validateBundle } from './contract.mjs'
import { reconcileUnknown } from './unknown.mjs'
import { assertLineage } from './lineage.mjs'
import { duplicateDecision, validateCandidates } from './decision.mjs'
import { recoveryFailure } from './failure.mjs'

export async function reconcileEvidence(request, { store } = {}) {
  try {
    validateOperation(request)
    const supplied = structuredClone(request)
    validateCandidates(supplied.candidates ?? [])
    const append = validateBundle(supplied.bundle, { allowUnknown: true })
    if (!store?.read) throw new Error('MISSING_DEPENDENCY')
    const current = await store.read(supplied.bundle.id)
    if (!append) return reconcileUnknown(supplied, current)
    assertLineage(supplied.bundle, current)
    const reconciliation = duplicateDecision(supplied, current)
    if (reconciliation?.required) return { ...recoveryFailure(new Error('AMBIGUOUS_DUPLICATE')), reconciliation }
    return { apiVersion: 'q4-workflow/v1', exitCode: 0, status: 'ready-to-import',
      reconciliation, id: supplied.bundle.id, currentRevision: current?.revisionId ?? null,
      save: { status: 'unsaved', verified: false }, capture: { savedContribution: 0, pendingImport: true } }
  } catch (error) { return recoveryFailure(error, { storeOperation: 'read' }) }
}
