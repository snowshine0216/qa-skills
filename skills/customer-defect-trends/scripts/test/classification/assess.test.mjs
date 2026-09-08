import { describe, expect, it } from 'vitest'
import { assessRecord, validateAssessment } from '../../lib/classification/assess.mjs'
import { ASSESSMENT_SCHEMA_VERSION } from '../../lib/classification/schema.mjs'
import { emptyConfidence } from '../../lib/classification/confidence.mjs'
import { assessmentIdentityDigest, sourceBundleDigest } from '../../lib/classification/digest.mjs'
import {
  adjacentCoverageLookup,
  matchingCitation,
} from './fixtures/lookup.mjs'

const VERSIONS = Object.freeze({
  classifierVersion: 'classifier/v1',
  promptVersion: 'prompt/v1',
  rubricVersion: 'rubric/v1',
  policyVersion: 'policy/v1',
})

const proposalFor = (lookup, extra = {}) => ({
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
  ...extra,
})

describe('assessRecord', () => {
  it('binds the lookup digest and copies provisionalScore into confidence only', () => {
    const lookup = adjacentCoverageLookup()
    const previous = assessRecord({
      key: 'BCIN-1',
      snapshotId: 'snap-1',
      lookup,
      proposal: proposalFor(lookup),
      versions: VERSIONS,
    })
    const assessment = assessRecord({
      key: 'BCIN-1',
      snapshotId: 'snap-1',
      lookup,
      proposal: proposalFor(lookup, { provisionalScore: 0.99 }),
      versions: VERSIONS,
      previousAssessment: previous,
    })
    expect(assessment.schemaVersion).toBe(ASSESSMENT_SCHEMA_VERSION)
    expect(assessment.sourceBundleDigest).toBe(sourceBundleDigest(lookup))
    expect(assessment.historicalCutoff).toBe(lookup.cutoffAt)
    expect(assessment.outcome).toBe('classified')
    expect(assessment.proposed.rca.value).toBe('missed-test')
    expect(assessment.proposed.rca.testingGapSubtype).toBe('missed-test')
    expect(assessment.proposed.rca.confidence.provisionalScore).toBe(0.99)
    expect(assessment.proposed.rca.confidence.auditTargetStatus).toBe('uncalibrated')
    expect(assessment.supersedes).toBe(assessmentIdentityDigest(previous))
    expect(assessment.currentlyVerified).toBeUndefined()
  })

  it('RCA-06 high provisionalScore cannot bypass a stale citation', () => {
    const lookup = adjacentCoverageLookup()
    const assessment = assessRecord({
      key: 'BCIN-1',
      snapshotId: 'snap-1',
      lookup,
      proposal: proposalFor(lookup, {
        citations: [{ id: 'stale', digest: 'c'.repeat(64) }],
        provisionalScore: 0.99,
      }),
      versions: VERSIONS,
    })
    expect(assessment.outcome).toBe('rejected')
    expect(assessment.proposed.rca.value).toBeNull()
    expect(assessment.proposed.rca.confidence.provisionalScore).toBe(0.99)
  })
})

describe('validateAssessment', () => {
  const valid = () => assessRecord({
    key: 'BCIN-1',
    snapshotId: 'snap-1',
    lookup: adjacentCoverageLookup(),
    proposal: proposalFor(adjacentCoverageLookup()),
    versions: VERSIONS,
  })

  it('throws on extra or missing keys, bad class, missing gist, and schema mismatch', () => {
    expect(validateAssessment(valid())).toMatchObject({ key: 'BCIN-1' })
    expect(() => validateAssessment({ ...valid(), extra: true })).toThrow(/unexpected|extra/i)
    const { counterevidence, ...missing } = valid()
    expect(counterevidence).toEqual([])
    expect(() => validateAssessment(missing)).toThrow(/missing/i)
    expect(() => validateAssessment({
      ...valid(),
      proposed: {
        ...valid().proposed,
        rca: { ...valid().proposed.rca, value: 'not-a-class', gist: 'x' },
      },
    })).toThrow(/class/i)
    expect(() => validateAssessment({
      ...valid(),
      proposed: {
        ...valid().proposed,
        rca: { ...valid().proposed.rca, gist: null },
      },
    })).toThrow(/gist/i)
    expect(() => validateAssessment({
      ...valid(),
      schemaVersion: 'customer-defect-trends-draft/v1',
    })).toThrow(/schema/i)
  })

  it('accepts insufficient_evidence as a terminal assessment', () => {
    const lookup = adjacentCoverageLookup({ evidenceStatus: 'unknown' })
    const assessment = assessRecord({
      key: 'BCIN-1',
      snapshotId: 'snap-1',
      lookup,
      proposal: proposalFor(lookup, { rca: { value: null, gist: null, alternatives: [], evidenceIds: [] } }),
      versions: VERSIONS,
    })
    expect(assessment.outcome).toBe('insufficient_evidence')
    expect(validateAssessment(assessment).outcome).toBe('insufficient_evidence')
    expect(assessment.proposed.rca.confidence).toEqual(emptyConfidence())
  })
})
