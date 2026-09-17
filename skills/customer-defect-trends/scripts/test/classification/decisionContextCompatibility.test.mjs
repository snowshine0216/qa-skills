import { describe, expect, it } from 'vitest'
import { assessRecord, validateAssessment } from '../../lib/classification/assess.mjs'
import {
  createPersistedAssessment,
  evidenceChangedFields,
  publicAssessment,
  validateDecisionContext,
} from '../../lib/classification/decisionContext.mjs'
import { decisionFromSidecar } from '../../lib/classification/readerState.mjs'
import { ASSESSMENT_SCHEMA_VERSION } from '../../lib/classification/schema.mjs'
import {
  FIRST_ACCEPTED, INVALIDATED, REACCEPTED, decisionContextFixture,
} from './fixtures/decisionContext.mjs'

const { assessmentFor, acceptedRecord, changedPair, conflictedAssessment, tamperedVariants } = decisionContextFixture()

describe('persisted decision context', () => {
  it('stale or tampered v2 context fails closed while strict drafter v1 stays compatible', () => {
    const { first } = changedPair()
    const record = acceptedRecord()
    const persisted = conflictedAssessment(record)
    const missing = { ...persisted }
    delete missing.decisionContext
    const staleRecord = acceptedRecord({
      overlay: { ...record.overlay, rcaAcceptedAt: REACCEPTED },
    })
    const staleValue = acceptedRecord({
      rcaClass: 'process-gap',
      rcaGist: 'Human retained a different class.',
    })
    const unknown = { ...persisted, schemaVersion: 'customer-defect-trends-assessment/v99' }
    const downgraded = { ...persisted, schemaVersion: ASSESSMENT_SCHEMA_VERSION }
    const wrongRecord = acceptedRecord({ key: 'BCFR-T999' })
    expect(tamperedVariants(persisted).every((row) => !validateDecisionContext(row))).toBe(true)
    expect(evidenceChangedFields({ assessment: missing, record })).toEqual({
      deliverySurface: true,
      capability: true,
      rca: true,
    })
    expect(evidenceChangedFields({ assessment: persisted, record: staleRecord }).rca).toBe(false)
    expect(evidenceChangedFields({ assessment: persisted, record: staleValue }).rca).toBe(true)
    expect(evidenceChangedFields({ assessment: unknown, record }).rca).toBe(true)
    expect(evidenceChangedFields({ assessment: downgraded, record }).rca).toBe(true)
    expect(evidenceChangedFields({ assessment: persisted, record: wrongRecord }).rca).toBe(true)
    expect(decisionFromSidecar(record, unknown).rca.currentlyVerified).toBe(false)
    expect(decisionFromSidecar(wrongRecord, persisted).rca.currentlyVerified).toBe(false)
    expect(publicAssessment(unknown)).not.toHaveProperty('decisionContext')
    expect(publicAssessment(persisted)).toMatchObject({ schemaVersion: ASSESSMENT_SCHEMA_VERSION })
    expect(publicAssessment(persisted)).not.toHaveProperty('decisionContext')
    expect(evidenceChangedFields({ assessment: first, record })).toEqual({})
    expect(() => validateAssessment({ ...first, decisionContext: persisted.decisionContext }))
      .toThrow(/unexpected/i)
  })

  it('allows the first acceptance on an unchanged previously unaccepted context', () => {
    const first = assessmentFor('snap-1', 'a'.repeat(64))
    const unaccepted = acceptedRecord({ rcaClass: null, rcaGist: null, overlay: {} })
    const prior = createPersistedAssessment({ assessment: first, record: unaccepted, at: FIRST_ACCEPTED })
    const next = assessmentFor('snap-2', 'a'.repeat(64), prior)
    const accepted = createPersistedAssessment({ assessment: next, previousAssessment: prior,
      record: acceptedRecord(), at: INVALIDATED })
    expect(accepted.decisionContext.fields.rca.requiresReview).toBe(false)
  })
})
