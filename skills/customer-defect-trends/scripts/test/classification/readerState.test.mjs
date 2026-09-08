import { describe, expect, it } from 'vitest'
import {
  assessmentSummary,
  chartRecordsFor,
  decorateRecord,
  humanOverlayFromRecord,
  publicDecision,
  summarizeDecisions,
  verifiedRecords,
} from '../../lib/classification/readerState.mjs'
import { trendsRecord } from '../projection/fixtures/record.mjs'

const ACCEPTED_AT = '2026-08-01T00:00:00.000Z'

const fieldDecision = (overrides = {}) => ({
  state: 'proposed',
  effectiveValue: null,
  currentlyVerified: false,
  ...overrides,
})

const decisionFor = (overrides = {}) => ({
  deliverySurface: fieldDecision({ effectiveValue: ['Library-Prompt'] }),
  capability: fieldDecision({ effectiveValue: ['export'] }),
  rca: fieldDecision({ effectiveValue: 'missed-test' }),
  currentlyVerifiedFields: [],
  ...overrides,
})

const draftFor = (overrides = {}) => ({
  schemaVersion: 'customer-defect-trends-draft/v1',
  key: 'BCFR-T001',
  deliverySurface: ['Library-Prompt'],
  capability: ['export'],
  rcaClass: 'missed-test',
  rcaGist: 'Coverage missed the export filter.',
  ...overrides,
})

const assessmentFor = (overrides = {}) => ({
  schemaVersion: 'customer-defect-trends-assessment/v1',
  key: 'BCFR-T001',
  snapshotId: 'snap-1',
  sourceBundleDigest: 'a'.repeat(64),
  outcome: 'classified',
  proposed: {
    rca: { testingGapSubtype: 'missed-test', gist: 'Acme Fixture Co INC0012345' },
  },
  ...overrides,
})

describe('decorateRecord', () => {
  it('returns a new object and never mutates the record or draft', () => {
    const record = Object.freeze(trendsRecord({
      key: 'BCFR-T001',
      deliverySurface: Object.freeze([]),
      capability: Object.freeze([]),
    }))
    const draft = Object.freeze(draftFor())
    const decision = Object.freeze(decisionFor())
    const decorated = decorateRecord({ record, assessment: null, decision, draft })
    expect(decorated).not.toBe(record)
    expect(record.deliverySurface).toEqual([])
    expect(record.rcaClass).toBeNull()
    expect(draft.deliverySurface).toEqual(['Library-Prompt'])
    expect(decorated.draft).toEqual(draft)
  })

  it('keeps human/record overlay values over a leftover draft', () => {
    const record = trendsRecord({
      key: 'BCFR-T001',
      deliverySurface: ['Library-Report'],
      capability: ['search'],
      rcaClass: 'spec-gap',
      rcaGist: 'Prompt locale decimal behavior is unspecified.',
    })
    const decorated = decorateRecord({
      record,
      assessment: null,
      decision: decisionFor(),
      draft: draftFor(),
    })
    expect(decorated.deliverySurface).toEqual(['Library-Report'])
    expect(decorated.capability).toEqual(['search'])
    expect(decorated.rcaClass).toBe('spec-gap')
    expect(decorated.rcaGist).toBe('Prompt locale decimal behavior is unspecified.')
    expect(decorated.effective).toEqual({
      deliverySurface: ['Library-Report'],
      capability: ['search'],
      rcaClass: 'spec-gap',
      rcaGist: 'Prompt locale decimal behavior is unspecified.',
    })
  })

  it('fills unlabeled overlay fields from the draft', () => {
    const record = trendsRecord({ key: 'BCFR-T001' })
    const decorated = decorateRecord({
      record,
      assessment: null,
      decision: null,
      draft: draftFor(),
    })
    expect(decorated.deliverySurface).toEqual(['Library-Prompt'])
    expect(decorated.capability).toEqual(['export'])
    expect(decorated.rcaClass).toBe('missed-test')
    expect(decorated.rcaGist).toBe('Coverage missed the export filter.')
    expect(decorated.assessment).toBeNull()
    expect(decorated.decision).toBeNull()
  })

  it('keeps the human RCA value on conflict and still attaches decision.rca.conflict', () => {
    const record = trendsRecord({
      key: 'BCFR-T001',
      rcaClass: 'spec-gap',
      rcaGist: 'Prompt locale decimal behavior is unspecified.',
      overlay: { rcaAcceptedAt: ACCEPTED_AT },
    })
    const decision = decisionFor({
      rca: fieldDecision({
        state: 'conflicted',
        effectiveValue: 'spec-gap',
        currentlyVerified: false,
        conflict: { prior: 'spec-gap', candidate: 'missed-test', evidenceChanged: true },
      }),
    })
    const decorated = decorateRecord({
      record,
      assessment: assessmentFor(),
      decision,
      draft: draftFor({ rcaClass: 'process-gap', rcaGist: 'draft gist' }),
    })
    expect(decorated.rcaClass).toBe('spec-gap')
    expect(decorated.effective.rcaClass).toBe('spec-gap')
    expect(decorated.decision.rca).toEqual({
      state: 'conflicted',
      effectiveValue: 'spec-gap',
      currentlyVerified: false,
      conflict: { prior: 'spec-gap', candidate: 'missed-test', evidenceChanged: true },
    })
    expect(decorated.draft.rcaClass).toBe('process-gap')
  })

  it('exposes a public decision without currentlyVerifiedFields', () => {
    const decorated = decorateRecord({
      record: trendsRecord({ key: 'BCFR-T001' }),
      decision: decisionFor({ currentlyVerifiedFields: ['deliverySurface'] }),
    })
    expect(decorated.decision).not.toHaveProperty('currentlyVerifiedFields')
    expect(publicDecision(decisionFor()).deliverySurface.state).toBe('proposed')
  })
})

describe('verifiedRecords', () => {
  it('keeps currentlyVerified fields and excludes conflicted and proposed', () => {
    const verified = decorateRecord({
      record: trendsRecord({ key: 'BCFR-T001', rcaClass: 'missed-test' }),
      decision: decisionFor({
        rca: fieldDecision({
          state: 'human_accepted',
          effectiveValue: 'missed-test',
          currentlyVerified: true,
        }),
      }),
    })
    const conflicted = decorateRecord({
      record: trendsRecord({ key: 'BCFR-T002', rcaClass: 'spec-gap' }),
      decision: decisionFor({
        rca: fieldDecision({
          state: 'conflicted',
          effectiveValue: 'spec-gap',
          currentlyVerified: false,
          conflict: { prior: 'spec-gap', candidate: 'missed-test', evidenceChanged: true },
        }),
      }),
    })
    const proposed = decorateRecord({
      record: trendsRecord({ key: 'BCFR-T003', rcaClass: 'no-test' }),
      decision: decisionFor({
        rca: fieldDecision({ state: 'proposed', effectiveValue: 'no-test', currentlyVerified: false }),
      }),
    })
    expect(verifiedRecords([verified, conflicted, proposed], 'rca').map((row) => row.key))
      .toEqual(['BCFR-T001'])
    expect(verifiedRecords([verified, conflicted, proposed], 'deliverySurface')).toEqual([])
  })
})

describe('chartRecordsFor', () => {
  it('keeps proposed and unverified chart values and drops conflicted, withdrawn, and stale', () => {
    const recordFor = (key, state, currentlyVerified = false) => decorateRecord({
      record: trendsRecord({ key, deliverySurface: ['Library-Report'] }),
      decision: decisionFor({
        deliverySurface: fieldDecision({
          state,
          effectiveValue: ['Library-Report'],
          currentlyVerified,
        }),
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
      'BCFR-T001',
      'BCFR-T002',
      'BCFR-T003',
      'BCFR-T004',
      'BCFR-T005',
      'BCFR-T006',
    ])
  })
})

describe('humanOverlayFromRecord', () => {
  it('reads overlay acceptedAt stamps onto deliverySurface, capability, and rcaClass', () => {
    const record = trendsRecord({
      key: 'BCFR-T001',
      deliverySurface: ['Library-Report'],
      capability: ['search'],
      rcaClass: 'spec-gap',
      overlay: {
        deliverySurfaceAcceptedAt: ACCEPTED_AT,
        capabilityAcceptedAt: null,
        rcaAcceptedAt: ACCEPTED_AT,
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
      outcome: 'classified',
      testingGapSubtype: 'missed-test',
      sourceBundleDigest: 'a'.repeat(64),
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
          rca: fieldDecision({
            state: 'human_accepted',
            effectiveValue: 'missed-test',
            currentlyVerified: true,
          }),
        }),
      }),
      decorateRecord({
        record: trendsRecord({ key: 'BCFR-T002', rcaClass: 'spec-gap' }),
        decision: decisionFor({
          rca: fieldDecision({
            state: 'conflicted',
            effectiveValue: 'spec-gap',
            currentlyVerified: false,
          }),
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
