import { describe, expect, it } from 'vitest'
import { evaluateEvidenceGates } from '../../lib/classification/evidenceRules.mjs'
import {
  adjacentCoverageLookup,
  completeInventoryLookup,
  exactUnexecutedLookup,
  matchingCitation,
  passingAssertionUnknownLookup,
  SOURCE_DIGEST,
  truncatedSearchLookup,
} from './fixtures/lookup.mjs'

const cited = (lookup, extra = {}) => ({
  lookup,
  citations: [matchingCitation(lookup.sources[0].identity)],
  currentlyVerified: false,
  ...extra,
})

const behavioralCensus = {
  requirementInventory: {
    kind: 'behavioral-requirements',
    completeness: 'complete',
    admission: { sourceKind: 'requirements', evidenceIds: ['census-1'] },
    evidenceIds: ['census-1'],
  },
}

describe('evaluateEvidenceGates', () => {
  it('RCA-01 Adjacent historical coverage plus precise scenario omission → evidence-supported missed-test (subject to precedence)', () => {
    const result = evaluateEvidenceGates(cited(adjacentCoverageLookup(behavioralCensus), {
      proposedClass: 'missed-test',
      supportedClasses: ['missed-test'],
    }))
    expect(result.pass).toBe(true)
    expect(result.outcome).toBe('classified')
    expect(result.primaryClass).toBe('missed-test')
    expect(result.testingGapSubtype).toBe('missed-test')
    expect(result.currentlyVerified).toBe(false)
  })

  it('RCA-02 Declared complete historical behavior inventory lacks coverage → scoped no-test; truncated/exhausted search must NOT become no-test', () => {
    const complete = evaluateEvidenceGates(cited(completeInventoryLookup(behavioralCensus), {
      proposedClass: 'no-test',
      supportedClasses: ['no-test'],
    }))
    expect(complete.pass).toBe(true)
    expect(complete.outcome).toBe('classified')
    expect(complete.primaryClass).toBe('no-test')
    expect(complete.testingGapSubtype).toBe('no-test')

    const truncated = evaluateEvidenceGates(cited(truncatedSearchLookup(), {
      proposedClass: 'no-test',
      supportedClasses: ['no-test'],
    }))
    expect(truncated.pass).toBe(false)
    expect(truncated.outcome).toBe('insufficient_evidence')
    expect(truncated.primaryClass).not.toBe('no-test')
    expect(truncated.testingGapSubtype).not.toBe('no-test')
  })

  it('RCA-03 Exact scenario exists but was not executed → process-gap + testingGapSubtype exact-test-not-run, not coverage absence', () => {
    const result = evaluateEvidenceGates(cited(exactUnexecutedLookup({
      executionInventoryComplete: true,
      executed: { status: 'unknown', attempts: [], inventoryComplete: true },
    }), {
      proposedClass: 'missed-test',
      supportedClasses: ['missed-test', 'no-test'],
    }))
    expect(result.pass).toBe(true)
    expect(result.outcome).toBe('classified')
    expect(result.primaryClass).toBe('process-gap')
    expect(result.testingGapSubtype).toBe('exact-test-not-run')
    expect(result.primaryClass).not.toBe('missed-test')
    expect(result.primaryClass).not.toBe('no-test')
  })

  it('RCA-04 Relevant test reports pass but assertion adequacy unknown → do not infer assertion-failure class; insufficient_evidence / assertion-unknown', () => {
    const result = evaluateEvidenceGates(cited(passingAssertionUnknownLookup(), {
      proposedClass: 'missed-test',
      supportedClasses: ['missed-test'],
    }))
    expect(result.pass).toBe(false)
    expect(result.outcome).toBe('insufficient_evidence')
    expect(result.testingGapSubtype).toBe('assertion-unknown')
    expect(result.primaryClass).not.toBe('missed-test')
    expect(result.primaryClass).not.toBe('no-test')
  })

  it('RCA-04 keeps an independently supported primary class beside assertion-unknown', () => {
    const result = evaluateEvidenceGates(cited(passingAssertionUnknownLookup(), {
      proposedClass: 'upgrade-path',
      supportedClasses: ['upgrade-path'],
    }))
    expect(result.pass).toBe(true)
    expect(result.outcome).toBe('classified')
    expect(result.primaryClass).toBe('upgrade-path')
    expect(result.testingGapSubtype).toBe('assertion-unknown')
  })

  it('RCA-05 Upgrade condition and testing gap both supported → primary upgrade-path (RCA_PRECEDENCE), orthogonal testingGapSubtype retained', () => {
    const result = evaluateEvidenceGates(cited(adjacentCoverageLookup(behavioralCensus), {
      proposedClass: 'missed-test',
      supportedClasses: ['upgrade-path', 'missed-test'],
    }))
    expect(result.pass).toBe(true)
    expect(result.outcome).toBe('classified')
    expect(result.primaryClass).toBe('upgrade-path')
    expect(result.testingGapSubtype).toBe('missed-test')
  })

  it('RCA-06 Unsupported or stale citation in model output → rejected/abstained; high provisionalScore cannot bypass', () => {
    const lookup = adjacentCoverageLookup()
    const rejected = evaluateEvidenceGates({
      lookup,
      proposedClass: 'missed-test',
      citations: [{ id: 'stale-id', digest: SOURCE_DIGEST }],
      supportedClasses: ['missed-test'],
    })
    expect(rejected.pass).toBe(false)
    expect(rejected.outcome).toBe('rejected')
    expect(rejected.primaryClass).toBeNull()

    const mismatch = evaluateEvidenceGates({
      lookup,
      proposedClass: 'missed-test',
      citations: [{ id: 'run-a', digest: 'b'.repeat(64) }],
      supportedClasses: ['missed-test'],
    })
    expect(mismatch.outcome).toBe('rejected')

    const abstained = evaluateEvidenceGates({
      lookup,
      proposedClass: null,
      citations: [{ id: 'missing', digest: SOURCE_DIGEST }],
    })
    expect(abstained.outcome).toBe('abstained')
    expect(abstained.pass).toBe(false)
    expect(abstained.currentlyVerified).toBe(false)
  })

  it('missing evidence stays insufficient_evidence', () => {
    const result = evaluateEvidenceGates(cited(
      adjacentCoverageLookup({ evidenceStatus: 'unknown' }),
      { proposedClass: 'missed-test' },
    ))
    expect(result.outcome).toBe('insufficient_evidence')
    expect(result.pass).toBe(false)
    expect(result.currentlyVerified).toBe(false)
  })

  it('incomplete exact execution inventory cannot establish exact test not run', () => {
    const result = evaluateEvidenceGates(cited({
      ...exactUnexecutedLookup(),
      executionInventoryComplete: false,
      executed: { status: 'unknown', attempts: [], inventoryComplete: false },
      evidenceStatus: 'partial',
    }, {
      proposedClass: 'missed-test',
      supportedClasses: ['missed-test', 'no-test'],
    }))
    expect(result.pass).toBe(false)
    expect(result.outcome).toBe('insufficient_evidence')
    expect(result.testingGapSubtype).not.toBe('exact-test-not-run')
    expect(result.primaryClass).not.toBe('process-gap')
  })

  it('title-only adjacent scenario cannot establish missed test', () => {
    const result = evaluateEvidenceGates(cited({
      ...adjacentCoverageLookup(),
      search: { complete: true, scope: 'metadata' },
      inventoryComplete: false,
      requirementInventory: {
        kind: 'known-planned-scenarios',
        completeness: 'unknown',
        requirements: [],
      },
    }, {
      proposedClass: 'missed-test',
      supportedClasses: ['missed-test', 'no-test'],
    }))
    expect(result.primaryClass).not.toBe('missed-test')
    expect(result.primaryClass).not.toBe('no-test')
    expect(result.testingGapSubtype).not.toBe('missed-test')
    expect(result.testingGapSubtype).not.toBe('no-test')
  })
})
