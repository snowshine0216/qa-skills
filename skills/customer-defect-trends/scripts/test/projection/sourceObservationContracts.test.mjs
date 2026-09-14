import { describe, expect, it } from 'vitest'
import { deriveOriginSourceObservations } from '../../lib/projection/sourceObservations.mjs'
import { buildSourceObservation } from '../../lib/investigation/observations.mjs'
import { projectSourceObservations } from '../../lib/projection/sourceObservations.mjs'

const context = Object.freeze({
  snapshotId: 'snap-unknown', reviewRevision: 4, lineageRevision: 'lineage-unknown',
  featureRelease: null, bundleVersion: null, caseRevision: null,
  definitionVersion: 'customer-origins/v1',
})

describe('origin-derived source observation contracts', () => {
  it('preserves unknown report-build scope and exact origin context', () => {
    const result = deriveOriginSourceObservations({
      context,
      scope: {
        kind: 'report-build', reportBuild: null, reportBuildState: 'unknown',
        populationIds: ['BCIN-1'], evaluationStatus: 'evaluated',
      },
      counts: { population: 1, reviewed: 1, knownOrigin: 1, unknownOrigin: 0 },
      buckets: [
        { id: 'source-release-unknown', memberIds: ['BCIN-1'] },
        { id: 'unknown', memberIds: [] },
      ],
    })
    expect(result.rows).toHaveLength(1)
    expect(result.rows[0]).toMatchObject({
      context,
      scope: {
        kind: 'report-build', reportBuild: null, reportBuildState: 'unknown',
        origin: 'source-release-unknown', populationIds: ['BCIN-1'],
      },
    })
  })

  it('keeps a normalized inconsistent observation unavailable', () => {
    const produced = buildSourceObservation({
      context, populationIds: ['BCIN-1'], contributorIds: ['BCIN-1'], unknownIds: [], total: 0,
    })
    const projected = projectSourceObservations({ sourceObservation: produced })
    expect(projected.rows).toHaveLength(1)
    expect(projected.rows[0]).toMatchObject({
      status: 'unavailable', reason: 'inconsistent-total', context,
      contributorIds: ['BCIN-1'],
    })
    expect(projected.rows[0].scope.populationIds).toEqual(['BCIN-1'])
  })
})
