import { describe, it, expect } from 'vitest'
import {
  parseCoveragePreservationRows,
  hasScopeReductionJustification,
  validateCoveragePreservationAudit,
  validateDraftCoveragePreservation,
} from '../../lib/coveragePreservation/coveragePreservationContract.mjs'
import { validateCoveragePreservationAuditHeader } from '../../lib/coveragePreservation/coveragePreservationAuditHeader.mjs'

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

  it('flags an unrecognizable header row verbatim', () => {
    const content = '## Coverage Preservation Audit\n| foo | bar |'
    expect(validateCoveragePreservationAuditHeader(content)).toEqual([
      'Coverage Preservation Audit column header missing or unrecognized: expected `| rendered_plan_path | prior_round_status | current_round_status | evidence_source | disposition | reason |` (or recognizable synonyms — see references/review-rubric-phase5a.md). First pipe row: `| foo | bar |`.',
    ])
  })

  it('flags an out-of-position canonical column by index, verbatim', () => {
    // 6 recognizable columns, but disposition and reason are swapped (columns
    // 5 and 6) relative to the canonical order.
    const content = '## Coverage Preservation Audit\n| path | prior_status | current_status | evidence | reason | disposition |'
    const failures = validateCoveragePreservationAuditHeader(content)
    expect(failures).toContain(
      'Coverage Preservation Audit column 5 should be `disposition` (or a synonym: verdict, action), got `reason`. The downstream validator parses by column position (see references/review-rubric-phase5a.md for the worked example).'
    )
    expect(failures).toContain(
      'Coverage Preservation Audit column 6 should be `reason` (or a synonym: reasoning, rationale, notes, comment), got `disposition`. The downstream validator parses by column position (see references/review-rubric-phase5a.md for the worked example).'
    )
  })

  it('accepts a well-formed header using canonical column names', () => {
    const content = '## Coverage Preservation Audit\n| rendered_plan_path | prior_round_status | current_round_status | evidence_source | disposition | reason |'
    expect(validateCoveragePreservationAuditHeader(content)).toEqual([])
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

  it('accepts a clarified merge only when the audit sidecar names a surviving target', () => {
    const afterDraft = '- Top\n    * Sub\n        - <P1> Combined Scenario\n            - exercise scenario A and its boundary\n'
    const notes = [
      '## Coverage Preservation Audit',
      '| rendered_plan_path | prior_round_status | current_round_status | evidence_source | disposition | reason |',
      '| --- | --- | --- | --- | --- | --- |',
      '| Top > Sub > Scenario A | preserved | clarified | context.md | pass | consolidated without losing coverage |',
    ].join('\n')
    const auditSidecar = { removed: [{
      removed_title: 'Scenario A', disposition: 'merged-into', target_title: 'Combined Scenario', reason: 'consolidated',
    }] }

    expect(validateCoveragePreservationAudit(notes, BEFORE_DRAFT, afterDraft, { auditSidecar }).ok).toBe(true)
    expect(validateCoveragePreservationAudit(notes, BEFORE_DRAFT, afterDraft, { auditSidecar: {
      removed: [{ ...auditSidecar.removed[0], target_title: 'Missing Scenario' }],
    } }).ok).toBe(false)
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
