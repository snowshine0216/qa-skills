import { describe, expect, it } from 'vitest'
import { createOriginHandlers, dispatchOriginRead } from '../../lib/http/origins.mjs'

const context = Object.freeze({
  snapshotId: 'snap-selected', reviewRevision: 4, lineageRevision: 'lineage-selected',
  featureRelease: null, bundleVersion: null, caseRevision: null,
  definitionVersion: 'customer-origins/v1',
})

const source = Object.freeze({
  context,
  records: [
    { key: 'BCIN-1', reportBuild: 'MicroStrategy ONE December 2025' },
    { key: 'BCIN-2', reportBuild: 'MicroStrategy ONE December 2025' },
    { key: 'BCIN-3', reportBuild: 'MicroStrategy ONE December 2025' },
  ],
  stamps: [
    {
      key: 'BCIN-1', decision: 'in-cohort', release: '25.12',
      source: { kind: 'feature', id: 'BCIN-10', release: '25.11' },
    },
    {
      key: 'BCIN-2', decision: 'in-cohort', release: '25.12',
      source: { kind: 'feature', id: 'BCIN-11', release: '25.11' },
    },
  ],
  lineage: [], proposals: [], previewByKey: new Map(), originScope: null,
  population: { snapshotId: 'snap-selected', activeKeys: ['BCIN-1', 'BCIN-2', 'BCIN-3'] },
  refreshManifest: {
    snapshotId: 'snap-selected', digest: 'manifest-selected', refreshStatus: 'published',
    assessmentIntegrated: true, assessmentStatus: 'complete', fullRefreshComplete: true,
  },
  searchReceipt: { complete: true, itemCount: 3 },
})

describe('GET /api/origins selected-scope observations', () => {
  it('binds descriptive observations to the selected origin population and context', async () => {
    const handlers = createOriginHandlers({ readOriginSources: async () => source })
    const response = await dispatchOriginRead(handlers, {
      method: 'GET', url: '/api/origins?reportBuild=25.12',
    })
    expect(response.sourceObservations).toHaveLength(1)
    expect(response.sourceObservations[0]).toMatchObject({
      context, supportedCount: 2, unknownCount: 1, total: 3,
      scope: { reportBuild: '25.12', origin: 'earlier-release' },
    })
    expect(response.sourceObservations[0].scope.populationIds).toEqual(['BCIN-1', 'BCIN-2', 'BCIN-3'])
  })
})
