import { describe, expect, it } from 'vitest'
import {
  adaptLegacyFindings,
  buildFindingsEnvelope,
  validateFindingsEnvelope,
} from '../../lib/investigation/findingsEnvelope.mjs'

const EARLIER = Object.freeze([
  'BCDA-8111', 'BCDA-8112', 'BCDA-9507', 'BCED-4705', 'BCIN-6936', 'BCIN-6968',
])
const OTHER_KNOWN = Object.freeze(['BCDA-8065', 'BCDA-8120', 'BCED-4942'])
const UNKNOWN = Object.freeze([
  'BCFR-4871',
  ...Array.from({ length: 57 }, (_, index) => `BCFR-P${String(index + 1).padStart(3, '0')}`),
])

function sourceObservation() {
  return {
    scope: {
      kind: 'report-build',
      reportBuild: '25.12',
      origin: 'earlier-release',
      bucketDefinition: 'accepted earlier-release source',
    },
    populationIds: [...EARLIER, ...OTHER_KNOWN, ...UNKNOWN],
    contributorIds: [...EARLIER],
    unknownIds: [...UNKNOWN],
    knownOrigin: 9,
    reviewed: 10,
    total: 67,
    sourceDigests: ['sha256:source-observation'],
    supportingEvidence: ['sha256:containment'],
    contradictingEvidence: [],
    limitations: ['accepted source linkage is not CDA proof'],
    nextCheck: 'capture artifact containment',
  }
}

describe('findings envelope', () => {
  it('findings envelope keeps a supported source observation when contrasts and dossiers are empty and never treats legacy absence as zero findings', () => {
    const envelope = buildFindingsEnvelope({
      sourceObservation: sourceObservation(),
      findings: {},
      dossiers: null,
      hypothesisTables: null,
      classifiedMechanisms: null,
    })

    expect(envelope).toMatchObject({
      schemaVersion: 'customer-defect-trends-findings/v2',
      readiness: {
        sourceObservations: { status: 'captured' },
        associations: { status: 'not-collected' },
        caseMechanisms: { status: 'not-collected' },
      },
      associations: [],
      caseMechanisms: [],
    })
    expect(envelope.sourceObservations).toHaveLength(1)
    expect(envelope.sourceObservations[0]).toMatchObject({
      id: 'source-observation:25.12:earlier-release',
      findingId: 'source-observation:source-observation:25.12:earlier-release',
      claimKind: 'source-observation',
      supportedCount: 6,
      unknownCount: 58,
      total: 67,
      knownOrigin: 9,
    })

    const absent = adaptLegacyFindings({ availability: 'not-collected', digests: [] })
    expect(absent).toMatchObject({
      associations: [],
      sourceObservations: [],
      caseMechanisms: [],
      readiness: {
        sourceObservations: { status: 'legacy-metadata-missing' },
        associations: { status: 'legacy-metadata-missing' },
        caseMechanisms: { status: 'legacy-metadata-missing' },
      },
      legacy: { adaptedFrom: 'not-collected', completeness: 'unknown' },
    })
    expect(absent.legacy).toBeTruthy()

    const legacyTable = {
      schemaVersion: 'customer-defect-trends-driver-finding/v1',
      claimKind: 'association',
      scopeDigest: 'golden-scope',
      table: {
        n11: 2, n10: 1, n01: 1, n00: 2,
        p1: 2 / 3, p0: 1 / 3, riskDifference: 100 / 3, riskRatio: 2,
        status: 'computed', reason: null,
      },
      exclusions: [{ id: 'BCFR-X001', reason: 'outside-window' }],
    }
    const adapted = adaptLegacyFindings({ twoByTwo: legacyTable })
    expect(adapted.associations).toEqual([
      expect.objectContaining({
        findingId: 'association:golden-scope',
        claimKind: 'association',
        table: legacyTable.table,
        exclusions: legacyTable.exclusions,
      }),
    ])
    expect(adapted.readiness.sourceObservations.status).toBe('legacy-metadata-missing')
    expect(adapted.readiness.caseMechanisms.status).toBe('legacy-metadata-missing')

    const duplicate = {
      ...envelope,
      associations: [
        { findingId: 'association:same', claimKind: 'association' },
        { findingId: 'association:same', claimKind: 'association' },
      ],
    }
    expect(validateFindingsEnvelope(duplicate)).toMatchObject({
      valid: false,
      errors: expect.arrayContaining(['duplicate-finding-id:associations:association:same']),
    })
    expect(validateFindingsEnvelope({ ...envelope, caseMechanisms: {} })).toMatchObject({
      valid: false,
      errors: expect.arrayContaining(['non-array-collection:caseMechanisms']),
    })
  })
})
