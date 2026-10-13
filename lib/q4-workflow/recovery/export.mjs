import { SCHEMA } from '../evidence/codec.mjs'
import { appendRecord } from '../evidence/records.mjs'
import { validateOperation, validateAppendIdentity } from './contract.mjs'
import { recoveryFailure } from './failure.mjs'

export function exportEvidence(request) {
  try {
    validateOperation(request)
    const append = structuredClone(request.append)
    validateAppendIdentity(append)
    const history = append.expectedRevision === null ? [] : [{ revisionId: append.expectedRevision }]
    const revision = appendRecord({ schema: SCHEMA, id: append.id, kind: append.kind, history }, append).record
    const bundle = { schema: SCHEMA, disposition: 'pending-import', id: append.id, kind: append.kind,
      expectedRevision: append.expectedRevision, sourceKey: append.sourceKey, actor: append.actor,
      recordedAt: append.recordedAt, revision, snapshot: append.payload }
    return { apiVersion: 'q4-workflow/v1', exitCode: 0, status: 'pending-import', export: bundle,
      save: { status: 'unsaved', verified: false }, capture: { savedContribution: 0, pendingImport: true } }
  } catch (error) { return recoveryFailure(error) }
}
