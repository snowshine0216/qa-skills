import { createHash } from 'node:crypto'

export function snapshotDigest({ activeKeys = [], searchReceipt = {} } = {}) {
  const payload = {
    activeKeys: [...activeKeys].toSorted(),
    retrievedAt: searchReceipt.retrievedAt ?? null,
    itemCount: searchReceipt.itemCount ?? 0,
  }
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex')
}
