export const BUILD = Object.freeze({
  component: 'Library',
  version: '25.12',
  digest: 'sha256:build-1',
  sourceRevision: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
})

export const DELIVERED = Object.freeze({
  ...BUILD,
  digest: 'sha256:build-2',
  sourceRevision: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
})

export const SNAPSHOT_ID = 'snap-matrix-1'

export const SOURCE_DIGESTS = Object.freeze({
  census: 'digest-census',
  inventory: 'digest-inventory',
})

export const SEARCH_SCOPE = Object.freeze({
  product: 'Library',
  repo: 'mstr-web',
  from: '2025-01-01T00:00:00.000Z',
  to: '2025-06-01T00:00:00.000Z',
  paths: Object.freeze(['plans/']),
})

export function freezeCell(fields) {
  return Object.freeze({ ...fields })
}

export function identityCell(fields) {
  return freezeCell({
    changeId: 'chg-1',
    cellId: 'cell-1',
    testedArtifact: BUILD,
    deliveredArtifact: DELIVERED,
    testedAt: '2026-01-01T00:00:00.000Z',
    deliveredAt: '2026-01-10T00:00:00.000Z',
    ...fields,
  })
}

export function inventoryCell(fields) {
  return freezeCell({
    changeId: 'chg-inv',
    cellId: 'cell-inv',
    inventoryComplete: true,
    executionInventoryComplete: true,
    ...fields,
  })
}

export function newlyIndexedPlan() {
  return Object.freeze({
    id: 'old-plan-1',
    product: 'Library',
    repo: 'mstr-web',
    occurredAt: '2025-03-01T00:00:00.000Z',
    path: 'plans/historical.md',
    indexedAt: '2026-09-01T00:00:00.000Z',
  })
}
