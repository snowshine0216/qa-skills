const READ_STATUSES = ['complete', 'partial', 'denied', 'unavailable', 'failed', 'not-read', 'not-applicable']

export function assertSourceReceipts(snapshot) {
  if (snapshot.sources === undefined) return
  if (!Array.isArray(snapshot.sources) || snapshot.sources.some(receipt => !receipt?.sourceId ||
    !READ_STATUSES.includes(receipt.status) || !receipt.coverage)) throw new Error('INVALID_SOURCE_RECEIPT')
}
