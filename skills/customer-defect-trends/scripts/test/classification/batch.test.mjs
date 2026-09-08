import { describe, expect, it } from 'vitest'
import { assessRecord } from '../../lib/classification/assess.mjs'
import { validateAssessmentBatch } from '../../lib/classification/batch.mjs'
import { sourceBundleDigest } from '../../lib/classification/digest.mjs'
import { adjacentCoverageLookup, matchingCitation } from './fixtures/lookup.mjs'

const VERSIONS = Object.freeze({
  classifierVersion: 'classifier/v1',
  promptVersion: 'prompt/v1',
  rubricVersion: 'rubric/v1',
  policyVersion: 'policy/v1',
})

function assessmentFor(key, lookup = adjacentCoverageLookup({ complaintKey: key })) {
  return assessRecord({
    key,
    snapshotId: 'snap-1',
    lookup,
    proposal: {
      deliverySurface: { values: ['Library'], evidenceIds: [lookup.sources[0].identity.id] },
      capability: { values: ['export'], evidenceIds: [lookup.sources[0].identity.id] },
      rca: {
        value: 'missed-test',
        gist: 'Adjacent export coverage omitted the filter permutation.',
        alternatives: [],
        evidenceIds: [lookup.sources[0].identity.id],
      },
      citations: [matchingCitation(lookup.sources[0].identity)],
      supportedClasses: ['missed-test'],
    },
    versions: VERSIONS,
  })
}

describe('validateAssessmentBatch', () => {
  it('accepts exactly one terminal assessment per active key', () => {
    const firstLookup = adjacentCoverageLookup({ complaintKey: 'BCIN-1' })
    const secondLookup = adjacentCoverageLookup({ complaintKey: 'BCIN-2' })
    const assessments = [assessmentFor('BCIN-1', firstLookup), assessmentFor('BCIN-2', secondLookup)]
    const result = validateAssessmentBatch({
      activeKeys: ['BCIN-1', 'BCIN-2'],
      snapshotId: 'snap-1',
      digestByKey: {
        'BCIN-1': sourceBundleDigest(firstLookup),
        'BCIN-2': sourceBundleDigest(secondLookup),
      },
      assessments,
    })
    expect(result.ok).toBe(true)
    expect(result.assessments).toHaveLength(2)
  })

  it('throws missing / duplicate / foreign / stale sourceBundleDigest', () => {
    const lookup = adjacentCoverageLookup({ complaintKey: 'BCIN-1' })
    const one = assessmentFor('BCIN-1', lookup)
    const digestByKey = { 'BCIN-1': sourceBundleDigest(lookup), 'BCIN-2': 'e'.repeat(64) }

    expect(() => validateAssessmentBatch({
      activeKeys: ['BCIN-1', 'BCIN-2'],
      snapshotId: 'snap-1',
      digestByKey,
      assessments: [one],
    })).toThrow(/missing/)

    expect(() => validateAssessmentBatch({
      activeKeys: ['BCIN-1'],
      snapshotId: 'snap-1',
      digestByKey,
      assessments: [one, { ...one }],
    })).toThrow(/duplicate/)

    expect(() => validateAssessmentBatch({
      activeKeys: ['BCIN-1'],
      snapshotId: 'snap-1',
      digestByKey,
      assessments: [{ ...one, key: 'BCIN-9' }],
    })).toThrow(/foreign/)

    expect(() => validateAssessmentBatch({
      activeKeys: ['BCIN-1'],
      snapshotId: 'snap-1',
      digestByKey: { 'BCIN-1': 'f'.repeat(64) },
      assessments: [one],
    })).toThrow(/stale/)

    expect(() => validateAssessmentBatch({
      activeKeys: ['BCIN-1'],
      snapshotId: 'snap-other',
      digestByKey,
      assessments: [one],
    })).toThrow(/stale/)
  })

  it('rejects an empty assessment list as not success', () => {
    expect(() => validateAssessmentBatch({
      activeKeys: ['BCIN-1'],
      snapshotId: 'snap-1',
      digestByKey: { 'BCIN-1': 'd'.repeat(64) },
      assessments: [],
    })).toThrow(/missing/)
    expect(() => validateAssessmentBatch({
      activeKeys: [],
      snapshotId: 'snap-1',
      digestByKey: {},
      assessments: [],
    })).toThrow(/missing/)
  })

  it('accepts insufficient_evidence as a terminal batch member', () => {
    const lookup = adjacentCoverageLookup({ complaintKey: 'BCIN-1', evidenceStatus: 'unknown' })
    const assessment = assessmentFor('BCIN-1', lookup)
    expect(assessment.outcome).toBe('insufficient_evidence')
    const result = validateAssessmentBatch({
      activeKeys: ['BCIN-1'],
      snapshotId: 'snap-1',
      digestByKey: { 'BCIN-1': sourceBundleDigest(lookup) },
      assessments: [assessment],
    })
    expect(result.ok).toBe(true)
  })
})
