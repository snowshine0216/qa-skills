// Task 3.3 Step 4: validateAuditSidecar (Task 3.1) must surface a malformed
// sidecar entry even in the exact case that motivates the sidecar in the
// first place — a phase-6 draft with fewer scenarios than `before`. Pure
// test against the two functions (validateDraftCoveragePreservation +
// validateAuditSidecar); the runtime wiring at phase5a/phase6
// post-validation is covered by the phase-6 suite
// (runPhase.auditSidecar.test.mjs).
import { describe, it, expect } from 'vitest'
import { validateAuditSidecar } from '../../lib/coveragePreservation/coveragePreservationAudit.mjs'
import { validateDraftCoveragePreservation } from '../../lib/reviewContracts/qaPlanValidators.mjs'

const before = [
  '- Core Functional Flows',
  '    - Sort',
  '        - Sort ascending on metric <P1>',
  '            - do it',
  '        - Sort descending on metric <P1>',
  '            - flip the order and verify',
].join('\n')

// Fewer scenarios than `before`: "Sort descending on metric" was removed.
const after = [
  '- Core Functional Flows',
  '    - Sort',
  '        - Sort ascending on metric <P1>',
  '            - do it',
].join('\n')

describe('validateAuditSidecar surfaces a malformed sidecar on a scenario-shrinking draft', () => {
  it('an unknown-disposition entry fails validateAuditSidecar', () => {
    const malformed = {
      round: 1,
      removed: [{ removed_title: 'Sort descending on metric', disposition: 'dropped', target_title: null, reason: 'x' }],
    }
    const result = validateAuditSidecar(malformed)
    expect(result.ok).toBe(false)
    expect(result.failures[0]).toMatch(/unknown disposition/)
  })

  it('an out-of-scope entry with a non-null target_title fails validateAuditSidecar', () => {
    const malformed = {
      round: 1,
      removed: [{ removed_title: 'Sort descending on metric', disposition: 'out-of-scope', target_title: 'Sort ascending on metric', reason: 'REJECT' }],
    }
    const result = validateAuditSidecar(malformed)
    expect(result.ok).toBe(false)
    expect(result.failures[0]).toMatch(/out-of-scope.*target_title.*null/)
  })

  it('a merged-into entry missing target_title fails validateAuditSidecar', () => {
    const malformed = {
      round: 1,
      removed: [{ removed_title: 'Sort descending on metric', disposition: 'merged-into', target_title: null, reason: 'union of steps' }],
    }
    const result = validateAuditSidecar(malformed)
    expect(result.ok).toBe(false)
    expect(result.failures[0]).toMatch(/merged-into.*requires a target_title/)
  })

  it('an entry missing reason fails validateAuditSidecar', () => {
    const malformed = {
      round: 1,
      removed: [{ removed_title: 'Sort descending on metric', disposition: 'merged-into', target_title: 'Sort ascending on metric' }],
    }
    const result = validateAuditSidecar(malformed)
    expect(result.ok).toBe(false)
    expect(result.failures[0]).toMatch(/missing reason/)
  })

  // auditedRemovals() (consumed by validateDraftCoveragePreservation) only
  // requires a truthy removed_title — it does NOT enforce the disposition/
  // target_title/reason schema. So the same malformed sidecar that fails
  // validateAuditSidecar still lets the scenario-shrinking draft pass
  // coverage preservation. This is the exact gap Task 3.3 obligation #2
  // closes by wiring validateAuditSidecar into phase5a/phase6
  // post-validation (see runPhase.auditSidecar.test.mjs) as an independent,
  // blocking check alongside the preservation validators.
  it('the same malformed sidecar still passes validateDraftCoveragePreservation on the scenario-shrinking draft (the pre-existing gap)', () => {
    const malformed = {
      round: 1,
      removed: [{ removed_title: 'Sort descending on metric', disposition: 'dropped', target_title: null, reason: 'x' }],
    }
    const preservation = validateDraftCoveragePreservation(before, after, { auditSidecar: malformed })
    const shape = validateAuditSidecar(malformed)

    expect(preservation.ok).toBe(true)
    expect(shape.ok).toBe(false)
  })

  it('a well-formed sidecar passes both validateAuditSidecar and validateDraftCoveragePreservation', () => {
    const wellFormed = {
      round: 1,
      removed: [{ removed_title: 'Sort descending on metric', disposition: 'merged-into', target_title: 'Sort ascending on metric', reason: 'union of steps + matrix rows' }],
    }
    expect(validateAuditSidecar(wellFormed).ok).toBe(true)
    expect(validateDraftCoveragePreservation(before, after, { auditSidecar: wellFormed }).ok).toBe(true)
  })
})
