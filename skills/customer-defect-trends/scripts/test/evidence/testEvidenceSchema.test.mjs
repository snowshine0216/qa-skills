import { describe, expect, it } from 'vitest'
import { validateTestEvidence } from '../../lib/evidence/testEvidenceSchema.mjs'
import { buildCoverageCells } from '../../lib/evidence/coverageCells.mjs'
import {
  cellInput,
  completeInventory,
  mappedAssertions,
  PLAN_REF,
  supportedAttempts,
} from './fixtures/coverageCells.mjs'

describe('validateTestEvidence', () => {
  it('test evidence schema rejects dangling cells and mixed source digests', () => {
    const built = buildCoverageCells(cellInput())
    const consistent = {
      schemaVersion: 'customer-defect-trends-test-evidence/v1',
      requirementInventory: completeInventory(),
      plans: cellInput().plans,
      ...built,
    }
    expect(validateTestEvidence(consistent)).toMatchObject({ ok: true, errors: [] })

    const danglingAttempt = {
      ...consistent,
      cells: [{ ...built.cells[0], attemptIds: ['missing-attempt-ref'] }],
    }
    const dangling = validateTestEvidence(danglingAttempt)
    expect(dangling.ok).toBe(false)
    expect(dangling.errors.some((error) => error.type === 'dangling-reference')).toBe(true)

    const danglingEvidence = validateTestEvidence({
      ...consistent,
      cells: [{ ...built.cells[0], evidenceIds: ['missing-evidence'] }],
    })
    expect(danglingEvidence.ok).toBe(false)
    expect(danglingEvidence.errors.some((error) => error.type === 'dangling-reference')).toBe(true)

    const mixed = validateTestEvidence({
      ...consistent,
      assertions: [{
        ...mappedAssertions()[0],
        planRef: 'ff'.repeat(32),
      }],
      cells: [{ ...built.cells[0], assertionIds: [mappedAssertions()[0].assertionRef] }],
    })
    expect(mixed.ok).toBe(false)
    expect(mixed.errors.some((error) => error.type === 'identity-mismatch' || error.type === 'dangling-reference')).toBe(true)

    const wrongPlan = validateTestEvidence({
      ...consistent,
      assertions: [{
        ...mappedAssertions()[0],
        planRef: PLAN_REF.planRef,
        assertionRef: mappedAssertions()[0].assertionRef,
      }],
      cells: [{
        ...built.cells[0],
        assertionIds: [mappedAssertions()[0].assertionRef],
        attemptIds: [supportedAttempts()[0].attemptRef],
      }],
      attempts: [{
        ...supportedAttempts()[0],
        planDigest: '00'.repeat(32),
      }],
    })
    expect(wrongPlan.ok).toBe(false)
    expect(wrongPlan.errors.some((error) => error.type === 'identity-mismatch')).toBe(true)
  })
})
