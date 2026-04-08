import { describe, it, expect } from 'vitest'
import {
  validateReviewDelta,
  validateCheckpointDelta,
  validateContextCoverageAudit,
  validateSectionReviewChecklist,
  validateCheckpointAudit,
  validateCoveragePreservationAudit,
} from '../lib/qaPlanValidators.mjs'

// ---------------------------------------------------------------------------
// Fix 1: extractTableRows accepts both "- cell | cell" and "| cell | cell |"
// ---------------------------------------------------------------------------

describe('validateContextCoverageAudit — standard markdown table rows (Fix 1)', () => {
  it('accepts list-row format (- cell | cell)', () => {
    const content = `## Context Artifact Coverage Audit
- context/jira_issue_FEAT-1.md | ## Feature Summary | consumed | Core Functional Flows | pass | ok
`
    // Pass the required entry as a "path::section" string (the format validateContextCoverageAudit expects)
    const result = validateContextCoverageAudit(content, [
      'context/jira_issue_FEAT-1.md::## Feature Summary',
    ])
    expect(result.failures).toHaveLength(0)
  })

  it('accepts standard markdown table format (| cell | cell |)', () => {
    const content = `## Context Artifact Coverage Audit
| Artifact | Section | Disposition | Mapped Plan Section | Checkpoint | Notes |
|---|---|---|---|---|---|
| context/jira_issue_FEAT-1.md | ## Feature Summary | consumed | Core Functional Flows | pass | ok |
`
    // Same required entry — validates the row was parsed from standard markdown correctly
    const result = validateContextCoverageAudit(content, [
      'context/jira_issue_FEAT-1.md::## Feature Summary',
    ])
    expect(result.failures).toHaveLength(0)
  })

  it('ignores markdown separator rows (|---|---|)', () => {
    const content = `## Context Artifact Coverage Audit
| Artifact | Section | Disposition | Mapped Plan Section | Checkpoint | Notes |
|---|---|---|---|---|---|
| context/jira_issue_FEAT-1.md | ## Feature Summary | consumed | Core Functional Flows | pass | ok |
`
    const result = validateContextCoverageAudit(content, [])
    // Separator row must not be parsed as a data row (no disposition-missing errors for it)
    expect(result.failures.some((f) => f.includes('|---|'))).toBe(false)
  })
})

describe('validateSectionReviewChecklist — standard markdown format (Fix 1)', () => {
  const CANONICAL = [
    'EndToEnd', 'Core Functional Flows', 'Error Handling / Recovery',
    'Regression / Known Risks', 'Compatibility', 'Security', 'i18n',
    'Accessibility', 'Performance / Resilience', 'Out of Scope / Assumptions',
  ]

  it('accepts list-row format', () => {
    const rows = CANONICAL.map((s) => `- ${s} | reviewed | none | none | pass`).join('\n')
    const content = `## Section Review Checklist\n${rows}\n`
    const result = validateSectionReviewChecklist(content)
    expect(result.failures).toHaveLength(0)
  })

  it('accepts standard markdown table format', () => {
    const rows = CANONICAL.map((s) => `| ${s} | reviewed | none | none | pass |`).join('\n')
    const content = `## Section Review Checklist\n| Section | Status | Issues | Required Action | Verdict |\n|---|---|---|---|---|\n${rows}\n`
    const result = validateSectionReviewChecklist(content)
    expect(result.failures).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// Fix 2: hasContradictoryTokens skips when overlap > 0.8
// ---------------------------------------------------------------------------
// We test this indirectly through validateCoveragePreservationAudit, which
// uses areEquivalentScenarioEntries -> hasContradictoryTokens internally.
// A simpler unit-test path: use validateReviewDelta with a phase4b-style
// scenario block that contains both 'open' and 'close' as equivalent blocks.
// We use validateCheckpointAudit as a proxy since it parses rows and does not
// call hasContradictoryTokens — the real place to confirm is integration.
// The simplest observable effect: coverage preservation audit must NOT
// reject a scenario that uses 'enabled' in a functionally identical context.

describe('validateCoveragePreservationAudit — no false positives for equivalent scenarios (Fix 2)', () => {
  // A scenario whose title contains 'enabled' in before AND 'enabled' in after
  // should be treated as equivalent, not contradictory.
  const scenario = `- Import File Enabled State
    * Import file button is enabled when valid file selected <P1>
        - Open the import dialog
            - Select a valid file
                - Confirm the import button is enabled`

  const before = `## Feature QA Plan\n${scenario}`
  const after = `## Feature QA Plan\n${scenario}`

  it('passes for structurally identical scenarios (no false contradictions)', () => {
    const reviewNotes = `## Coverage Preservation Audit
- Import File Enabled State | preserved | preserved | source | pass | unchanged
`
    const result = validateCoveragePreservationAudit(reviewNotes, before, after)
    expect(result.failures).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// Fix 5: validateReviewDelta verdict section — only first bullet is disposition
// ---------------------------------------------------------------------------

describe('validateReviewDelta — narrative bullets after disposition do not cause failures (Fix 5)', () => {
  const base = `## Blocking Findings Resolution
- none | — | — | no findings | resolved

## Verdict After Refactor
`

  it('accepts a clean accept verdict', () => {
    const content = `${base}- accept\n`
    const result = validateReviewDelta(content)
    expect(result.ok).toBe(true)
  })

  it('accepts accept verdict followed by narrative context bullets', () => {
    const content = `${base}- accept
- BF-1 resolved: added Performance / Resilience section
- BF-2 resolved: added Browse Values Dialog regression scenario
`
    const result = validateReviewDelta(content)
    expect(result.ok).toBe(true)
  })

  it('accepts return phase5a verdict followed by narrative bullets', () => {
    const content = `${base}- return phase5a
- Missing coverage for import error states
`
    const result = validateReviewDelta(content)
    expect(result.ok).toBe(true)
  })

  it('rejects an invalid disposition even when followed by valid-looking narrative', () => {
    const content = `${base}- bad_disposition
- accept context here
`
    const result = validateReviewDelta(content)
    expect(result.ok).toBe(false)
    expect(result.failures.some((f) => f.includes('invalid disposition'))).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// Fix 5 (same): validateCheckpointDelta Final Disposition narrative bullets
// ---------------------------------------------------------------------------

describe('validateCheckpointDelta — narrative bullets after disposition do not cause failures (Fix 5)', () => {
  const base = `## Blocking Checkpoint Resolution
- none | — | — | resolved

## Advisory Checkpoint Resolution
- none

## Final Disposition
`

  it('accepts a clean accept final disposition', () => {
    const content = `${base}- accept\n`
    const result = validateCheckpointDelta(content)
    expect(result.ok).toBe(true)
  })

  it('accepts accept followed by narrative context bullets', () => {
    const content = `${base}- accept
- All 15 checkpoints evaluated, none blocking
- Release recommendation included
`
    const result = validateCheckpointDelta(content)
    expect(result.ok).toBe(true)
  })

  it('rejects invalid disposition', () => {
    const content = `${base}- bad_value
`
    const result = validateCheckpointDelta(content)
    expect(result.ok).toBe(false)
    expect(result.failures.some((f) => f.includes('invalid disposition'))).toBe(true)
  })
})
