import { describe, expect, it } from 'vitest'
import { buildSourceObservation } from '../../lib/investigation/observations.mjs'
import { projectQuantitative } from '../../lib/projection/quantitative.mjs'

const CAUSAL = /caused|causal-savings|100%-prevented/i
const EARLIER_IDS = Object.freeze([
  'BCDA-8111', 'BCDA-8112', 'BCDA-9507', 'BCED-4705', 'BCIN-6936', 'BCIN-6968',
])
const OTHER_KNOWN_IDS = Object.freeze(['BCDA-8065', 'BCDA-8120', 'BCED-4942'])
const UNKNOWN_IDS = Object.freeze([
  'BCFR-4871',
  ...Array.from({ length: 57 }, (_, index) => `BCFR-P${String(index + 1).padStart(3, '0')}`),
])
const POPULATION_IDS = Object.freeze([...EARLIER_IDS, ...OTHER_KNOWN_IDS, ...UNKNOWN_IDS])

const earlierObservationInput = () => ({
  scope: { kind: 'report-build', reportBuild: '25.12', origin: 'earlier-release' },
  context: {
    snapshotId: 'snap-s24', reviewRevision: 4, lineageRevision: 'origin-s24',
    featureRelease: null, bundleVersion: null, caseRevision: null,
    definitionVersion: 'customer-origins/v1',
  },
  populationIds: [...POPULATION_IDS], contributors: [...EARLIER_IDS], unknownIds: [...UNKNOWN_IDS],
  knownOrigin: 9, reviewed: 10, total: 67,
  limitations: ['accepted source linkage is not CDA proof'], nextCheck: 'capture artifact containment',
  supportingEvidence: ['sha256:containment'], contradictingEvidence: [],
})

const projectObservation = (observation, origins) => projectQuantitative({
  findings: [], dossiers: [], origins,
  investigation: { sourceObservation: observation },
})

function expectUnavailable(rows) {
  for (const quantitative of rows) {
    expect(quantitative.findings).toEqual([])
    expect(quantitative.sourceObservations.every((row) => row.status === 'unavailable')).toBe(true)
    expect(quantitative.sourceObservations.every((row) => typeof row.reason === 'string')).toBe(true)
    expect(quantitative.sourceObservations.some((row) => row.status === 'supported-observation')).toBe(false)
  }
}

describe('source observations stay outside comparative findings', () => {
  it('source observation survives with no contrasts or dossiers', () => {
    const raw = earlierObservationInput()
    const produced = buildSourceObservation(raw)
    const emptyBundle = { findings: [], dossiers: [], contrasts: null, investigation: { dossiers: [] } }
    const fromRaw = projectQuantitative({ ...emptyBundle, investigation: { ...emptyBundle.investigation, sourceObservation: raw } })
    const fromNormalized = projectQuantitative({
      ...emptyBundle, investigation: { ...emptyBundle.investigation, sourceObservation: produced },
    })
    expect(fromRaw.sourceObservations).toHaveLength(1)
    expect(fromRaw.sourceObservations[0]).toMatchObject({
      claimKind: 'source-observation', status: 'supported-observation',
      contributorIds: [...EARLIER_IDS].toSorted(), unknownCount: 58, supportedCount: 6,
      total: 67, knownOrigin: 9, reviewed: 10,
    })
    expect(fromRaw.sourceObservations[0].unknownIds).toEqual([...UNKNOWN_IDS].toSorted())
    expect(fromRaw.sourceObservations[0].scope.populationIds).toHaveLength(67)
    expect(fromRaw.sourceObservations[0].supportingEvidence).toEqual(['sha256:containment'])
    expect(fromRaw.sourceObservations[0].contradictingEvidence).toEqual([])
    expect(fromRaw.findings).toEqual([])
    expect(fromNormalized.sourceObservations).toEqual(fromRaw.sourceObservations)
    expect(fromNormalized.findings).toEqual([])
    for (const value of [fromRaw, fromNormalized]) {
      expect(JSON.stringify(value)).not.toMatch(CAUSAL)
      expect(value).not.toEqual(expect.objectContaining({ familyId: expect.anything() }))
      expect(JSON.stringify(value.sourceObservations ?? [])).not.toMatch(/"riskRatio":\s*(?!null)/)
    }
    const absent = projectQuantitative({ findings: [], dossiers: [], contrasts: null })
    expect(absent.sourceObservations).toEqual([])
    expect(absent.findings).toEqual([])
    expect(absent.sourceObservationState).toEqual({ status: 'no-input', reason: 'source-observations-absent' })
  })

  it('source observation contributors reject incompatible scope', () => {
    const raw = earlierObservationInput()
    const overlapping = projectObservation({
      ...raw, contributors: ['BCDA-9507', 'BCFR-4871'], unknownIds: ['BCFR-4871', 'BCFR-P001'],
    })
    const outsidePopulation = projectObservation({ ...raw, contributors: ['BCDA-9507', 'ZZZZ-1'] })
    const origins = {
      scope: { reportBuild: '25.12', populationIds: [...POPULATION_IDS], evaluationStatus: 'evaluated' },
      counts: { population: 67, knownOrigin: 9, reviewed: 10, unknownOrigin: 58 },
      context: raw.context,
      buckets: [
        { id: 'earlier-release', memberIds: [...EARLIER_IDS] },
        { id: 'same-release', memberIds: [...OTHER_KNOWN_IDS.slice(0, 2)] },
        { id: 'unknown', memberIds: [...UNKNOWN_IDS] },
      ],
    }
    const wrongBucket = projectObservation({ ...raw, contributors: ['BCDA-8065'] }, origins)
    const nestedScope = projectObservation({
      ...raw, populationIds: undefined,
      scope: { ...raw.scope, populationIds: [...POPULATION_IDS] },
      contributors: ['BCDA-9507', 'ZZZZ-1'],
    })
    expectUnavailable([overlapping, outsidePopulation, wrongBucket, nestedScope])
  })
})
