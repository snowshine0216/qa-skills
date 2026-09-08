const SHA = {
  escape: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  noEscape: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
  repair: 'cccccccccccccccccccccccccccccccccccccccc',
  unresolved: 'dddddddddddddddddddddddddddddddddddddddd',
  carried: 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
}

const retrievedAt = '2026-03-01T00:00:00.000Z'

const inventoryRow = (fields) => ({
  product: 'Library',
  repo: 'mstr-web',
  surfaces: ['Library-Report'],
  artifact: {
    component: 'Library',
    version: '25.12',
    digest: `sha256:art-${fields.inventoryId}`,
    sourceRevision: fields.commitSha,
  },
  digest: `sha256:${fields.inventoryId}`,
  retrievedAt,
  carriedForward: false,
  ...fields,
})

export const CHANGE_IDS = Object.freeze({
  escape: `Library:mstr-web:${SHA.escape}`,
  noEscape: `Library:mstr-web:${SHA.noEscape}`,
  repair: `Library:mstr-web:${SHA.repair}`,
  unresolved: `Library:mstr-web:${SHA.unresolved}`,
  carried: `Library:mstr-web:${SHA.carried}`,
})

export function mixedInventory() {
  return [
    inventoryRow({
      inventoryId: 'inv-escape-feature',
      changeId: CHANGE_IDS.escape,
      commitSha: SHA.escape,
      featureKey: 'BCFR-1001',
      category: 'feature',
      deliveredAt: '2026-01-15T00:00:00.000Z',
    }),
    inventoryRow({
      inventoryId: 'inv-maintenance-no-ticket',
      changeId: CHANGE_IDS.noEscape,
      commitSha: SHA.noEscape,
      featureKey: null,
      category: 'maintenance',
      deliveredAt: '2026-01-16T00:00:00.000Z',
      surfaces: ['Library-Dashboard'],
    }),
    inventoryRow({
      inventoryId: 'inv-repair',
      changeId: CHANGE_IDS.repair,
      commitSha: SHA.repair,
      featureKey: 'BCFR-2002',
      category: 'repair',
      deliveredAt: '2026-01-17T00:00:00.000Z',
    }),
    inventoryRow({
      inventoryId: 'inv-unresolved-dependency',
      changeId: CHANGE_IDS.unresolved,
      commitSha: SHA.unresolved,
      featureKey: 'BCFR-3003',
      category: 'dependency',
      deliveredAt: '2026-01-18T00:00:00.000Z',
    }),
    inventoryRow({
      inventoryId: 'inv-carried-forward',
      changeId: CHANGE_IDS.carried,
      commitSha: SHA.carried,
      featureKey: 'BCFR-4004',
      category: 'feature',
      deliveredAt: '2025-10-01T00:00:00.000Z',
      carriedForward: true,
    }),
  ]
}

export function mixedDefects() {
  return [
    {
      key: 'BCIN-9001',
      linkedChangeId: CHANGE_IDS.escape,
      attribution: 'resolved',
    },
    {
      key: 'BCIN-9002',
      linkedChangeId: null,
      attribution: 'unmatched',
      couldBelongTo: [CHANGE_IDS.unresolved],
    },
  ]
}

export const COMPLETE_OUTCOME_SOURCES = Object.freeze({
  complete: true,
  required: ['customer-defects', 'internal-findings'],
  digest: 'sha256:outcomes-complete',
  retrievedAt,
})

export const MATURE_WINDOW = Object.freeze({
  mature: true,
  days: 90,
  asOf: '2026-06-01T00:00:00.000Z',
})

export function mixedCensusInput() {
  return {
    inventory: mixedInventory(),
    defects: mixedDefects(),
    outcomeSources: COMPLETE_OUTCOME_SOURCES,
    window: MATURE_WINDOW,
    snapshotId: 'snap-delivery-1',
  }
}
