// Store ingress for qa-progress records. The first accepted actor/recordedAt
// of a source key is the immutable envelope; restarts and re-extractions
// reuse it so the store request digest cannot drift on transport metadata.
async function acceptedEnvelope(store, id, sourceKey, envelope) {
  const current = await store.read(id)
  const accepted = current?.history.find(record => record.sourceKey === sourceKey)
  return { current, envelope: accepted ? { actor: accepted.actor, recordedAt: accepted.recordedAt } : envelope }
}

export async function appendAccepted(store, { id, kind, sourceKey, payload, expectedRevision }, envelope) {
  const { current, envelope: accepted } = await acceptedEnvelope(store, id, sourceKey, envelope)
  // Revision-bound payloads must retain the caller's precondition, including null.
  const predecessor = expectedRevision === undefined ? current?.revisionId ?? null : expectedRevision
  const saved = await store.append({ id, kind, sourceKey, payload, expectedRevision: predecessor, ...accepted })
  return saved.receipt
}

// Cursor/inventory advancement requires a verified read-back of the receipt.
export async function verifiedReadback(store, receipt) {
  const readback = await store.read(receipt.id, { revision: receipt.revisionId })
  if (readback?.digest !== receipt.digest) throw new Error('READBACK_FAILURE')
  return { id: receipt.id, revisionId: receipt.revisionId, digest: receipt.digest, readback: true }
}

// Immutable acceptance: replay is a no-op, changed bytes are a queued conflict.
export async function acceptRecord(store, record, envelope) {
  try {
    const receipt = await appendAccepted(store, record, envelope)
    return { outcome: receipt.replay ? 'replayed' : 'accepted', sourceKey: record.sourceKey }
  } catch (error) {
    if (error.message !== 'SOURCE_CONFLICT') throw error
    return { outcome: 'conflict', sourceKey: record.sourceKey, code: 'SOURCE_CONFLICT' }
  }
}
