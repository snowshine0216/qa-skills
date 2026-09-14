import { describe, expect, it } from 'vitest'
import { buildSourceObservation } from '../../lib/investigation/observations.mjs'

describe('buildSourceObservation', () => {
  it('discloses 6 earlier sources, 58 unknown outcomes, scope, limits, and exact contributors', () => {
    const contributors = ['BCIN-1', 'BCIN-2', 'BCIN-3', 'BCIN-4', 'BCIN-5', 'BCIN-6']
    const unknownIds = Array.from({ length: 58 }, (_, i) => `U-${i + 1}`)
    expect(buildSourceObservation({
      scope: '25.12 feature cohort', total: 67,
      contributors, unknownIds, populationIds: [...contributors, ...unknownIds, 'OTHER-1', 'OTHER-2', 'OTHER-3'],
      limitations: ['accepted source linkage is not CDA proof'], nextCheck: 'capture artifact containment',
    })).toMatchObject({
      status: 'supported-observation', supportedCount: 6, unknownCount: 58, total: 67,
      contributorIds: ['BCIN-1', 'BCIN-2', 'BCIN-3', 'BCIN-4', 'BCIN-5', 'BCIN-6'],
      scope: '25.12 feature cohort', limitations: ['accepted source linkage is not CDA proof'], nextCheck: 'capture artifact containment',
    })
  })

  it('distinguishes absent input from an evaluated set with no supported finding', () => {
    expect(buildSourceObservation()).toMatchObject({ status: 'no-input', reason: 'source-observations-absent' })
    expect(buildSourceObservation({
      scope: '25.12', total: 2, populationIds: ['BCIN-1', 'BCIN-2'], contributors: [], unknownIds: [],
    }))
      .toMatchObject({ status: 'no-supported-finding', supportedCount: 0, unknownCount: 0 })
  })

  const EARLIER = ['BCDA-8111', 'BCDA-8112', 'BCDA-9507', 'BCED-4705', 'BCIN-6936', 'BCIN-6968']
  const OTHER_KNOWN = ['BCDA-8065', 'BCDA-8120', 'BCED-4942']
  const UNKNOWN = ['BCFR-4871', ...Array.from({ length: 57 }, (_, i) => `BCFR-P${String(i + 1).padStart(3, '0')}`)]
  const POPULATION = [...EARLIER, ...OTHER_KNOWN, ...UNKNOWN]
  const fixtureInput = (overrides = {}) => ({
    scope: { kind: 'report-build', reportBuild: '25.12', origin: 'earlier-release' },
    populationIds: [...POPULATION],
    contributors: [...EARLIER],
    unknownIds: [...UNKNOWN],
    knownOrigin: 9,
    reviewed: 10,
    total: 67,
    limitations: ['accepted source linkage is not CDA proof'],
    nextCheck: 'capture artifact containment',
    supportingEvidence: ['sha256:containment'],
    contradictingEvidence: [],
    ...overrides,
  })

  it('preserves explicit population knownOrigin and reviewed from raw contributors', () => {
    const observation = buildSourceObservation(fixtureInput())
    expect(observation).toMatchObject({
      status: 'supported-observation',
      supportedCount: 6,
      unknownCount: 58,
      total: 67,
      knownOrigin: 9,
      reviewed: 10,
      contributorIds: [...EARLIER].toSorted(),
    })
    expect(observation.populationIds).toHaveLength(67)
    expect(observation.contributorIds.length + observation.unknownIds.length).toBe(64)
    expect(observation.supportingEvidence).toEqual(['sha256:containment'])
    expect(observation.contradictingEvidence).toEqual([])
  })

  it('preserves explicit population knownOrigin and reviewed from normalized contributorIds', () => {
    const produced = buildSourceObservation(fixtureInput())
    const { contributors: _ignored, ...normalized } = {
      ...produced,
      contributorIds: produced.contributorIds,
    }
    const observation = buildSourceObservation(normalized)
    expect(observation.contributorIds).toEqual(produced.contributorIds)
    expect(observation.populationIds).toEqual(produced.populationIds)
    expect(observation).toMatchObject({
      status: 'supported-observation', total: 67, knownOrigin: 9, reviewed: 10, unknownCount: 58,
    })
  })

  it('rejects declared totals that do not match populationIds', () => {
    expect(buildSourceObservation(fixtureInput({ total: 64 }))).toMatchObject({
      status: 'unavailable', reason: 'inconsistent-total',
    })
  })
})
