import { describe, expect, it } from 'vitest'
import { buildSourceObservation } from '../../lib/investigation/observations.mjs'

describe('buildSourceObservation', () => {
  it('discloses 6 earlier sources, 58 unknown outcomes, scope, limits, and exact contributors', () => {
    expect(buildSourceObservation({
      scope: '25.12 feature cohort', total: 67,
      contributors: ['BCIN-1', 'BCIN-2', 'BCIN-3', 'BCIN-4', 'BCIN-5', 'BCIN-6'],
      unknownIds: Array.from({ length: 58 }, (_, i) => `U-${i + 1}`),
      limitations: ['accepted source linkage is not CDA proof'], nextCheck: 'capture artifact containment',
    })).toMatchObject({
      status: 'supported-observation', supportedCount: 6, unknownCount: 58, total: 67,
      contributorIds: ['BCIN-1', 'BCIN-2', 'BCIN-3', 'BCIN-4', 'BCIN-5', 'BCIN-6'],
      scope: '25.12 feature cohort', limitations: ['accepted source linkage is not CDA proof'], nextCheck: 'capture artifact containment',
    })
  })

  it('distinguishes absent input from an evaluated set with no supported finding', () => {
    expect(buildSourceObservation()).toMatchObject({ status: 'no-input', reason: 'source-observations-absent' })
    expect(buildSourceObservation({ scope: '25.12', total: 2, contributors: [], unknownIds: [] }))
      .toMatchObject({ status: 'no-supported-finding', supportedCount: 0, unknownCount: 0 })
  })
})
