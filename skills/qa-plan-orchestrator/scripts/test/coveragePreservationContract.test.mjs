import { describe, it, expect } from 'vitest'
import {
  parseCoveragePreservationRows,
  hasScopeReductionJustification,
  validateCoveragePreservationAudit,
  validateDraftCoveragePreservation,
} from '../lib/coveragePreservationContract.mjs'
import { validateCoveragePreservationAuditHeader } from '../lib/coveragePreservationAuditHeader.mjs'

// Focused unit tests for the coverage-preservation contract extracted from
// qaPlanValidators.mjs in Batch 3B (was the 69-line validateCoveragePreservationAudit,
// plus its header-shape sibling split into its own leaf for the 200-line cap).
// Imported from physical home, not the facade.

describe('parseCoveragePreservationRows', () => {
  it('parses a coverage-preservation audit row', () => {
    const content = [
      '## Coverage Preservation Audit',
      '| Top > A > Scenario | preserved | preserved | context.md | pass | still present |',
    ].join('\n')
    expect(parseCoveragePreservationRows(content)).toEqual([{
      renderedPlanPath: 'Top > A > Scenario', priorRoundStatus: 'preserved', currentRoundStatus: 'preserved',
      evidenceSource: 'context.md', disposition: 'pass', reason: 'still present',
    }])
  })
})

describe('hasScopeReductionJustification', () => {
  it('recognizes evidence-bearing justification text', () => {
    expect(hasScopeReductionJustification('confirmed via Jira evidence')).toBe(true)
  })

  it('rejects unjustified text', () => {
    expect(hasScopeReductionJustification('no reason given')).toBe(false)
  })
})

describe('validateCoveragePreservationAuditHeader', () => {
  it('is a no-op when the section is absent', () => {
    expect(validateCoveragePreservationAuditHeader('no section here')).toEqual([])
  })

  it('flags an unrecognizable header row', () => {
    const content = '## Coverage Preservation Audit\n| foo | bar |'
    expect(validateCoveragePreservationAuditHeader(content).length).toBeGreaterThan(0)
  })
})

describe('validateCoveragePreservationAudit', () => {
  const BEFORE_DRAFT = '- Top\n    * Sub\n        - <P1> Scenario A\n            - step\n'
  const AFTER_DRAFT_SAME = BEFORE_DRAFT

  it('passes when nothing was removed and no audit rows are required', () => {
    const result = validateCoveragePreservationAudit('', BEFORE_DRAFT, AFTER_DRAFT_SAME)
    expect(result.ok).toBe(true)
  })

  it('requires an audit row when a scenario disappears between rounds', () => {
    const afterDraft = '- Top\n    * Sub\n        - <P1> Scenario B\n            - step\n'
    const result = validateCoveragePreservationAudit('', BEFORE_DRAFT, afterDraft)
    expect(result.ok).toBe(false)
    expect(result.failures.some((f) => f.includes('Missing coverage audit row'))).toBe(true)
  })
})

describe('validateDraftCoveragePreservation', () => {
  it('flags a silently dropped scenario with no audit sidecar', () => {
    const before = '- Top\n    * Sub\n        - <P1> Scenario Alpha unique wording here\n            - press the alpha control\n'
    const after = '- Top\n    * Sub\n        - <P1> Scenario Zeta totally unrelated content\n            - press the zeta control\n'
    const result = validateDraftCoveragePreservation(before, after)
    expect(result.ok).toBe(false)
    expect(result.failures[0]).toContain('silent coverage regression detected')
  })

  it('passes when the scenario is preserved verbatim', () => {
    const draft = '- Top\n    * Sub\n        - <P1> Scenario A\n            - step\n'
    expect(validateDraftCoveragePreservation(draft, draft).ok).toBe(true)
  })
})
