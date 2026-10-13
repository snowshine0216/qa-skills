import { digestValue } from '../evidence/codec.mjs'

export function assertReadback(bundle, saved, readback) {
  for (const record of [saved, readback]) {
    const envelope = record && Object.fromEntries(Object.keys(bundle.revision).map(key => [key, record[key]]))
    if (!record || digestValue(envelope) !== digestValue(bundle.revision) || record.id !== bundle.id || record.revisionId !== bundle.revision.revisionId ||
      record.digest !== bundle.revision.digest || digestValue(record.snapshot) !== bundle.revision.digest ||
      record.envelopeDigest !== bundle.revision.envelopeDigest || record.receipt?.status !== 'saved' ||
      record.receipt.verified !== true || record.receipt.id !== bundle.id ||
      record.receipt.revisionId !== record.revisionId || record.receipt.digest !== record.digest ||
      !/^[a-f0-9]{64}$/.test(record.receipt.bytesDigest)) throw new Error('READBACK_FAILURE')
  }
  if (saved.receipt.bytesDigest !== readback.receipt.bytesDigest) throw new Error('READBACK_FAILURE')
}
