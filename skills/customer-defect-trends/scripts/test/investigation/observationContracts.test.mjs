import { describe, expect, it } from 'vitest'
import { buildSourceObservation } from '../../lib/investigation/observations.mjs'

describe('source observation evidence contracts', () => {
  it('rejects supported membership without a verifiable population', () => {
    expect(buildSourceObservation({
      scope: { kind: 'report-build', reportBuild: '25.12' },
      contributorIds: ['BCIN-1'],
      unknownIds: [],
      total: 1,
    })).toMatchObject({ status: 'unavailable', reason: 'scope-unverifiable' })
  })

  it('rejects malformed ids and contradictory totals', () => {
    expect(buildSourceObservation({
      populationIds: ['BCIN-1'], contributorIds: ['../secret'], unknownIds: [], total: 1,
    })).toMatchObject({ status: 'unavailable', reason: 'malformed-ids' })
    expect(buildSourceObservation({
      populationIds: ['BCIN-1'], contributorIds: ['BCIN-1'], unknownIds: [], total: 0,
    })).toMatchObject({ status: 'unavailable', reason: 'inconsistent-total' })
  })

  it('retains legitimate explicit zero-population semantics', () => {
    expect(buildSourceObservation({
      scope: { kind: 'report-build', reportBuild: '25.12' },
      populationIds: [], contributorIds: [], unknownIds: [], total: 67,
    })).toMatchObject({ status: 'unavailable', reason: 'inconsistent-total', total: 67 })
    expect(buildSourceObservation({
      scope: { kind: 'report-build', reportBuild: '25.10' },
      populationIds: [], contributorIds: [], unknownIds: [], total: 0,
    })).toMatchObject({ status: 'no-supported-finding', total: 0, populationIds: [] })
  })
})
