import { selectHistory } from '../review/history.mjs'
import { projectResources } from './projection.mjs'
import { validateResources } from './contract.mjs'
import { digestValue } from '../evidence/codec.mjs'
import { resourceEnvelopes, missingResourceAttempts } from './lineage.mjs'

export async function readResources(id, { store, revision, cutoff, viewId } = {}) {
  const saved = await store.read(id, { revision })
  if (!saved) throw new Error('RECORD_NOT_FOUND')
  const records = selectHistory(saved, { revision, cutoff })
  const result = records.at(-1), snapshot = result.snapshot
  const envelopes = resourceEnvelopes(snapshot)
  return { apiVersion: 'q4-workflow/v1', exitCode: 0, id, revisionId: result.revisionId, snapshotDigest: result.digest,
    snapshot: structuredClone(snapshot), resources: projectResources(envelopes, { viewId, missingAttempts: missingResourceAttempts(snapshot) }),
    save: { ...saved.receipt, revisionId: result.revisionId, digest: result.digest }, asOf: cutoff ?? result.recordedAt }
}

export async function importResources(request, { store } = {}) {
  try {
    validateResources(request.resources)
    if (request.apiVersion !== 'q4-workflow/v1' || request.permitted !== true) throw new Error('INVALID_CONTRACT')
    const saved = await store.read(request.id)
    const replay = saved?.history.find(record => record.sourceKey === request.sourceKey)
    if (replay) {
      if (replay.snapshot.resourceImportDigest !== digestValue(request)) throw new Error('SOURCE_CONFLICT')
      const result = await readResources(request.id, { store })
      return { ...result, save: { ...result.save, replay: true } }
    }
    const payload = { ...(saved?.snapshot ?? {}), resourceImportDigest: digestValue(request),
      resourceImports: [...(saved?.snapshot.resourceImports ?? []), structuredClone(request.resources)] }
    // Projection conflicts are rejected before handing the write to the owning store.
    projectResources(resourceEnvelopes(payload))
    const committed = await store.append({ id: request.id, kind: request.kind, sourceKey: request.sourceKey,
      actor: request.actor, recordedAt: request.recordedAt, expectedRevision: request.expectedRevision, payload })
    return await readResources(request.id, { store, revision: committed.revisionId })
  } catch (error) { return { apiVersion: 'q4-workflow/v1', exitCode: ['INVALID_RESOURCES', 'INVALID_CONTRACT', 'UNSUPPORTED_SCHEMA', 'UNSAFE_CONTENT'].includes(error.message) ? 1 : 3, error: error.message, save: { status: 'not-saved' } } }
}
