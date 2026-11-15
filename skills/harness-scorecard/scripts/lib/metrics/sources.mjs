// Latest receipt per source → { status, quarantined } used by result state rules. Pure.
export const sourceStatus = (receipts) =>
  receipts.reduce((map, r) => new Map(map).set(r.sourceId, { status: r.status, quarantined: (r.quarantined ?? []).length }), new Map())

export const latestReceipts = (receipts) => [...receipts.reduce((map, r) => new Map(map).set(r.sourceId, r), new Map()).values()]
