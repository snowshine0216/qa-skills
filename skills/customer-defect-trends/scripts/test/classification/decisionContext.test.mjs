import { describe, expect, it } from 'vitest'
import {
  acknowledgesField,
  createPersistedAssessment,
  evidenceChangedFields,
  validateDecisionContext,
} from '../../lib/classification/decisionContext.mjs'
import { assessmentIdentityDigest } from '../../lib/classification/digest.mjs'
import { decisionFromSidecar } from '../../lib/classification/readerState.mjs'
import { PERSISTED_ASSESSMENT_SCHEMA_VERSION } from '../../lib/classification/schema.mjs'
import {
  FIRST_ACCEPTED, INVALIDATED, REACCEPTED, decisionContextFixture,
} from './fixtures/decisionContext.mjs'

const { assessmentFor, acceptedRecord, changedPair, conflictedAssessment } = decisionContextFixture()

describe('persisted decision context', () => {
  it('first acceptance requires a valid current timestamp', () => {
    const previous = { acceptedAt: null, acceptedValue: null, invalidatedAt: null }
    expect(acknowledgesField({ acceptedAt: 42, acceptedValue: 'missed-test' }, previous)).toBe(false)
    expect(acknowledgesField({ acceptedAt: '', acceptedValue: 'missed-test' }, previous)).toBe(false)
    expect(acknowledgesField({ acceptedAt: 'not-a-date', acceptedValue: 'missed-test' }, previous)).toBe(false)
    expect(acknowledgesField({ acceptedAt: FIRST_ACCEPTED, acceptedValue: 'missed-test' }, previous)).toBe(true)
  })
  it('persisted reload retains conflict for an unchanged accepted class after changed evidence', () => {
    const persisted = conflictedAssessment()
    const { first, second } = changedPair()

    expect(persisted.schemaVersion).toBe(PERSISTED_ASSESSMENT_SCHEMA_VERSION)
    expect(assessmentIdentityDigest(persisted)).toBe(assessmentIdentityDigest(second))
    expect(persisted.supersedes).toBe(assessmentIdentityDigest(first))
    expect(validateDecisionContext(persisted)).toBe(true)
    expect(evidenceChangedFields({ assessment: persisted, record: acceptedRecord() }))
      .toEqual({ deliverySurface: true, capability: true, rca: true })
  })

  it('repeated refresh carries the original invalidation across unchanged evidence', () => {
    const secondPersisted = conflictedAssessment()
    const third = assessmentFor('snap-3', 'b'.repeat(64), secondPersisted)
    const thirdPersisted = createPersistedAssessment({
      assessment: third,
      previousAssessment: secondPersisted,
      record: acceptedRecord(),
      at: '2026-09-03T00:00:00.000Z',
    })

    expect(thirdPersisted.decisionContext.fields.rca).toMatchObject({
      requiresReview: true,
      invalidatedAt: INVALIDATED,
    })
    expect(evidenceChangedFields({ assessment: thirdPersisted, record: acceptedRecord() }).rca)
      .toBe(true)
  })

  it('newer explicit acceptance clears only its field until another digest changes', () => {
    const conflicted = conflictedAssessment()
    const third = assessmentFor('snap-3', 'b'.repeat(64), conflicted)
    const reaccepted = acceptedRecord({
      overlay: {
        deliverySurfaceAcceptedAt: FIRST_ACCEPTED,
        capabilityAcceptedAt: FIRST_ACCEPTED,
        rcaAcceptedAt: REACCEPTED,
      },
    })
    const acknowledged = createPersistedAssessment({
      assessment: third, previousAssessment: conflicted, record: reaccepted, at: '2026-09-03T00:00:00.000Z',
    })
    const equalStamp = createPersistedAssessment({
      assessment: third, previousAssessment: conflicted, record: acceptedRecord(), at: '2026-09-03T00:00:00.000Z',
    })
    const olderStamp = createPersistedAssessment({
      assessment: third, previousAssessment: conflicted,
      record: acceptedRecord({
        overlay: { ...acceptedRecord().overlay, rcaAcceptedAt: '2026-07-01T00:00:00.000Z' },
      }),
      at: '2026-09-03T00:00:00.000Z',
    })

    expect(equalStamp.decisionContext.fields.rca.requiresReview).toBe(true)
    expect(olderStamp.decisionContext.fields.rca.requiresReview).toBe(true)
    expect(evidenceChangedFields({ assessment: acknowledged, record: reaccepted }))
      .toEqual({ deliverySurface: true, capability: true, rca: false })
    expect(evidenceChangedFields({ assessment: conflicted, record: reaccepted }).rca).toBe(false)
    expect(decisionFromSidecar(reaccepted, conflicted).rca).toMatchObject({
      state: 'human_accepted', currentlyVerified: true,
    })
    const fourth = assessmentFor('snap-4', 'c'.repeat(64), acknowledged)
    const invalidatedAgain = createPersistedAssessment({
      assessment: fourth, previousAssessment: acknowledged, record: reaccepted, at: '2026-09-04T00:00:00.000Z',
    })
    expect(evidenceChangedFields({ assessment: invalidatedAgain, record: reaccepted }).rca)
      .toBe(true)
  })
})
