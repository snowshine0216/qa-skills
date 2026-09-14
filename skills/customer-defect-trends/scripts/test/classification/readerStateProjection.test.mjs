import { describe, expect, it } from 'vitest'
import {
  assessmentSummary,
  chartRecordsFor,
  decorateRecord,
  humanOverlayFromRecord,
  summarizeDecisions,
} from '../../lib/classification/readerState.mjs'
import { trendsRecord } from '../projection/fixtures/record.mjs'

const ACCEPTED_AT = '2026-08-01T00:00:00.000Z'
function fieldDecision(overrides = {}) {
  return { state: 'proposed', effectiveValue: null, currentlyVerified: false, ...overrides }
}
function decisionFor(overrides = {}) {
  return {
    deliverySurface: fieldDecision({ effectiveValue: ['Library-Prompt'] }),
    capability: fieldDecision({ effectiveValue: ['export'] }),
    rca: fieldDecision({ effectiveValue: 'missed-test' }),
    currentlyVerifiedFields: [],
    ...overrides,
  }
}
function assessmentFor(overrides = {}) {
  return {
    schemaVersion: 'customer-defect-trends-assessment/v1', key: 'BCFR-T001', snapshotId: 'snap-1',
    sourceBundleDigest: 'a'.repeat(64), outcome: 'classified',
    proposed: { rca: { testingGapSubtype: 'missed-test', gist: 'Acme Fixture Co INC0012345' } },
    ...overrides,
  }
}

describe('chartRecordsFor', () => {
  it('keeps proposed and unverified chart values and drops conflicted, withdrawn, and stale', () => {
    const recordFor = (key, state, currentlyVerified = false) => decorateRecord({
      record: trendsRecord({ key, deliverySurface: ['Library-Report'] }),
      decision: decisionFor({
        deliverySurface: fieldDecision({ state, effectiveValue: ['Library-Report'], currentlyVerified }),
      }),
    })
    expect(chartRecordsFor([
      recordFor('BCFR-T001', 'proposed'),
      recordFor('BCFR-T002', 'human_accepted', true),
      recordFor('BCFR-T003', 'auto_accepted', true),
      recordFor('BCFR-T004', 'insufficient_evidence'),
      recordFor('BCFR-T005', 'needs_review'),
      trendsRecord({ key: 'BCFR-T006', deliverySurface: ['Library-Report'] }),
      recordFor('BCFR-T007', 'conflicted'),
      recordFor('BCFR-T008', 'withdrawn'),
      recordFor('BCFR-T009', 'stale'),
    ], 'deliverySurface').map((row) => row.key)).toEqual([
      'BCFR-T001', 'BCFR-T002', 'BCFR-T003', 'BCFR-T004', 'BCFR-T005', 'BCFR-T006',
    ])
  })
})

describe('humanOverlayFromRecord', () => {
  it('reads overlay acceptedAt stamps onto deliverySurface, capability, and rcaClass', () => {
    const record = trendsRecord({
      key: 'BCFR-T001', deliverySurface: ['Library-Report'], capability: ['search'], rcaClass: 'spec-gap',
      overlay: {
        deliverySurfaceAcceptedAt: ACCEPTED_AT, capabilityAcceptedAt: null, rcaAcceptedAt: ACCEPTED_AT,
      },
    })
    expect(humanOverlayFromRecord(record)).toEqual({
      deliverySurface: { value: ['Library-Report'], acceptedAt: ACCEPTED_AT },
      capability: null,
      rca: { value: 'spec-gap', acceptedAt: ACCEPTED_AT },
    })
  })
})

describe('assessmentSummary', () => {
  it('keeps outcome, testingGapSubtype, and digest and drops customer secrets', () => {
    const summary = assessmentSummary(assessmentFor())
    expect(summary).toEqual({
      outcome: 'classified', testingGapSubtype: 'missed-test', sourceBundleDigest: 'a'.repeat(64),
    })
    expect(JSON.stringify(summary)).not.toMatch(/Acme Fixture Co|INC0012345/)
  })
})

describe('summarizeDecisions', () => {
  it('counts states with an explicit population denominator', () => {
    const records = [
      decorateRecord({
        record: trendsRecord({ key: 'BCFR-T001', rcaClass: 'missed-test' }),
        decision: decisionFor({
          rca: fieldDecision({ state: 'human_accepted', effectiveValue: 'missed-test', currentlyVerified: true }),
        }),
      }),
      decorateRecord({
        record: trendsRecord({ key: 'BCFR-T002', rcaClass: 'spec-gap' }),
        decision: decisionFor({
          rca: fieldDecision({ state: 'conflicted', effectiveValue: 'spec-gap', currentlyVerified: false }),
        }),
      }),
      trendsRecord({ key: 'BCFR-T003' }),
    ]
    const summary = summarizeDecisions(records)
    expect(summary.population).toBe(3)
    expect(summary.rca.human_accepted).toEqual({ count: 1, denominator: 3 })
    expect(summary.rca.conflicted).toEqual({ count: 1, denominator: 3 })
    expect(summary.rca.proposed).toEqual({ count: 0, denominator: 3 })
    expect(summary.rca.currentlyVerified).toEqual({ count: 1, denominator: 3 })
    expect(summary.deliverySurface.proposed).toEqual({ count: 2, denominator: 3 })
  })
})
