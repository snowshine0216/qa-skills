import { inspectImportEvidence } from './evidence.mjs'
import { validateBundle, validateOperation } from './contract.mjs'
import { reconcileEvidence } from './reconcile.mjs'
import { assertReadback } from './readback.mjs'
import { recoveryFailure, attachPending } from './failure.mjs'

export async function importEvidence(request, { store, evidenceReader } = {}) {
  let pending = null
  try {
    validateOperation(request)
    const supplied = structuredClone(request)
    const { bundle } = supplied
    validateBundle(bundle, { allowUnknown: true })
    pending = bundle
    if (!store?.append || !store?.read) throw new Error('MISSING_DEPENDENCY')
    const reconciliation = await reconcileEvidence(supplied, { store })
    if (reconciliation.exitCode !== 0) return attachPending(reconciliation, pending)
    const integrity = await inspectImportEvidence(bundle.snapshot, evidenceReader)
    const saved = await store.append(structuredClone(validateBundle(bundle)))
    const readback = await store.read(bundle.id, { revision: saved.revisionId })
    assertReadback(bundle, saved, readback)
    return { apiVersion: 'q4-workflow/v1', exitCode: 0, status: saved.receipt.replay ? 'replay' : 'imported', id: readback.id,
      revisionId: readback.revisionId, digest: readback.digest, save: { ...readback.receipt, replay: saved.receipt.replay },
      integrity, verifiedConfirmation: false,
      reconciliation: reconciliation.reconciliation,
      capture: { savedContribution: saved.receipt.replay ? 0 : 1, pendingImport: false } }
  } catch (error) { return attachPending(recoveryFailure(error, { storeOperation: 'import' }), pending) }
}
