import { describe, it, expect } from 'vitest'
import { validateAcceptanceCriteriaCoverageAudit } from '../../lib/reviewContracts/acceptanceCriteriaAuditContract.mjs'

// Focused unit tests for the acceptance-criteria-audit contract extracted
// from qaPlanValidators.mjs in Batch 3B (was the 54-line
// validateAcceptanceCriteriaCoverageAudit). Imported from physical home, not the facade.

describe('validateAcceptanceCriteriaCoverageAudit', () => {
  it('requires the section to be present', () => {
    const result = validateAcceptanceCriteriaCoverageAudit('')
    expect(result.ok).toBe(false)
    expect(result.missingSection).toBe(true)
  })

  it('is satisfied by the auto-satisfied marker', () => {
    const content = '## Acceptance Criteria Coverage Audit\n_no acceptance criteria — gate auto-satisfied_'
    expect(validateAcceptanceCriteriaCoverageAudit(content).ok).toBe(true)
  })

  it('requires at least one AC row when there is no marker', () => {
    const content = '## Acceptance Criteria Coverage Audit\nno rows and no marker here\n## Next Section\nx'
    const result = validateAcceptanceCriteriaCoverageAudit(content)
    expect(result.failures[0]).toContain('no AC rows and no auto-satisfied marker')
  })

  it('flags an unmapped AC id', () => {
    const content = '## Acceptance Criteria Coverage Audit\n| AC1 | text | unmapped | reason |'
    const result = validateAcceptanceCriteriaCoverageAudit(content)
    expect(result.unmappedAcIds).toEqual(['AC1'])
    expect(result.ok).toBe(false)
  })

  it('flags an unknown disposition value', () => {
    const content = '## Acceptance Criteria Coverage Audit\n| AC1 | text | bogus | reason |'
    const result = validateAcceptanceCriteriaCoverageAudit(content)
    expect(result.invalidDispositions).toEqual([{ ac_id: 'AC1', disposition: 'bogus' }])
  })

  it('passes a well-formed mapped AC row', () => {
    const content = '## Acceptance Criteria Coverage Audit\n| AC1 | text | mapped | reason |'
    expect(validateAcceptanceCriteriaCoverageAudit(content).ok).toBe(true)
  })
})
