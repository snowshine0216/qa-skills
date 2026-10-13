import { exportEvidence } from '../recovery/export.mjs'
import { recoveryFailure, attachPending } from '../recovery/failure.mjs'
import { readCheckin } from './read.mjs'

export async function saveCheckin(request, payload, { store }) {
  const append = { id: request.id, kind: 'risk-checkin', sourceKey: request.sourceKey, actor: request.actor,
    recordedAt: payload.recordedAt, expectedRevision: request.expectedRevision, payload }
  const pending = exportEvidence({ apiVersion: 'q4-workflow/v1', permitted: true, append })
  if (pending.exitCode !== 0) return pending
  try {
    const committed = await store.append(append)
    const readback = await readCheckin(request.id, { store, revision: committed.revisionId })
    if (readback.exitCode !== 0 || readback.snapshotDigest !== committed.digest || readback.save?.verified !== true ||
      readback.save.bytesDigest !== committed.receipt.bytesDigest) throw new Error('READBACK_FAILURE')
    return readback
  } catch (error) { return attachPending(recoveryFailure(error, { storeOperation: 'write' }), pending.export) }
}
