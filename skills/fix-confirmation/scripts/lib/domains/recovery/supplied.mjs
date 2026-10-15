import { SCHEMA } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { validateOperation, validateBundle } from '../../../../../../lib/q4-workflow/recovery/contract.mjs'
import { recoveryFailure } from '../../../../../../lib/q4-workflow/recovery/failure.mjs'
import { validateInput } from '../confirmation/contract.mjs'
import { resumeDraft } from './resumeDraft.mjs'
import { initialState } from '../confirmation/state.mjs'
import { readSuppliedSource } from '../confirmation/sources.mjs'

export async function exportSuppliedInput(input, { clock = () => new Date().toISOString(), source } = {}) {
  try {
    validateInput(input)
    validateOperation(input)
    const original = structuredClone(input)
    const recordedAt = clock()
    const sources = await readSuppliedSource(original, source, recordedAt)
    const snapshot = original.resume ? resumeDraft(original, structuredClone(sources.receipt), recordedAt) :
      initialState(original, structuredClone(sources), recordedAt)
    const bundle = { schema: SCHEMA, disposition: 'pending-import', id: snapshot.workId, kind: 'fc-work',
      expectedRevision: { state: 'unknown', reason: 'Original store predecessor not verified',
        ...(original.resume ? { suppliedReference: original.resume } : {}) },
      sourceKey: original.sourceKey + ':intake', actor: original.actor, recordedAt,
      revision: { state: 'unknown', reason: 'Revision requires verified predecessor and explicit reconciliation' }, snapshot }
    validateOperation({ apiVersion: input.apiVersion, permitted: true, bundle })
    validateBundle(bundle, { allowUnknown: true })
    return { apiVersion: 'q4-workflow/v1', exitCode: 0, status: 'pending-import', export: bundle,
      save: { status: 'unsaved', verified: false }, capture: { savedContribution: 0, pendingImport: true } }
  } catch (error) { return recoveryFailure(error) }
}
