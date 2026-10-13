import { reviewFailure } from '../review/failure.mjs'

export async function readCheckin(id, { store, revision } = {}) {
  try {
    if (!store?.read) throw new Error('MISSING_DEPENDENCY')
    const saved = await store.read(id, { revision })
    if (!saved) throw new Error('RECORD_NOT_FOUND')
    if (saved.kind !== 'risk-checkin') throw new Error('IDENTITY_CONFLICT')
    return { apiVersion: 'q4-workflow/v1', exitCode: 0, id, revisionId: saved.revisionId,
      snapshotDigest: saved.digest, snapshot: saved.snapshot, save: saved.receipt }
  } catch (error) { return reviewFailure(error) }
}
