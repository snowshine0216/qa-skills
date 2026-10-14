import { describe, it, expect } from 'vitest'
import * as allValidators from '../../lib/reviewContracts/qaPlanValidators.mjs'
import {
  validateReviewDelta,
  validatePhase5aAcceptanceGate,
  validateCheckpointDelta,
  validateContextCoverageAudit,
  validateSectionReviewChecklist,
  validateCheckpointAudit,
  validateCoveragePreservationAudit,
  validateSubcategoryCohesion,
  validateStandardQaChecklist,
  validatePhase4bCategoryLayering,
  validateFinalLayering,
  validateCanonicalLayerCompleteness,
  validateExecutableSteps,
  validateE2EMinimum,
  validateRoundProgression,
  validateQualityDelta,
  validateDraftCoveragePreservation,
  validateJourneySynthesisTablePresent,
  validateJourneySynthesisTablePreservation,
  validateArtifactInventoryCoverage,
  parseJourneySynthesisTableRows,
  validateNoDraftUsageSection,
  validatePhase4aSubcategoryDraft,
  validateInternalStateInvariants,
} from '../../lib/reviewContracts/qaPlanValidators.mjs'

// ---------------------------------------------------------------------------
// Fix 1: extractTableRows accepts both "- cell | cell" and "| cell | cell |"
//         and skips header rows (the row immediately above a |---|---| separator)
// ---------------------------------------------------------------------------

describe('validateContextCoverageAudit — standard markdown table rows (Fix 1)', () => {
  it('accepts list-row format (- cell | cell)', () => {
    const content = `## Context Artifact Coverage Audit
- context/jira_issue_FEAT-1.md | ## Feature Summary | consumed | Core Functional Flows | pass | ok
`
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
    const result = validateContextCoverageAudit(content, [
      'context/jira_issue_FEAT-1.md::## Feature Summary',
    ])
    expect(result.failures).toHaveLength(0)
  })

  // BCIN-8194 live-run regression: a Jira child-issue summary legitimately
  // contains a pipe ("## Child Issue: BCDS-3814 — Server | Add the flag to
  // disable email notifications"). listContextAuditRequirements captures the
  // heading VERBATIM, but extractTableRows split every row on a bare `|`, so
  // that heading could never survive as one cell — no audit row could satisfy
  // the requirement, and phase 5a became unpassable no matter what the reviewer
  // wrote. Escaping the pipe is the standard Markdown answer; the splitter has
  // to honour it.
  it('honours an escaped pipe (\\|) inside a cell rather than splitting on it', () => {
    const content = `## Context Artifact Coverage Audit
| Artifact | Section | Disposition | Mapped Plan Section | Checkpoint | Notes |
|---|---|---|---|---|---|
| context/jira_related_issues_FEAT-1.md | ## Child Issue: BCDS-3814 — Server \\| Add the flag | consumed | Core Functional Flows | pass | ok |
`
    const result = validateContextCoverageAudit(content, [
      'context/jira_related_issues_FEAT-1.md::## Child Issue: BCDS-3814 — Server | Add the flag',
    ])
    expect(result.failures).toHaveLength(0)
  })

  it('honours an escaped pipe in list-row format too', () => {
    const content = `## Context Artifact Coverage Audit
- context/jira_related_issues_FEAT-1.md | ## Child Issue: BCDS-3814 — Server \\| Add the flag | consumed | Core Functional Flows | pass | ok
`
    const result = validateContextCoverageAudit(content, [
      'context/jira_related_issues_FEAT-1.md::## Child Issue: BCDS-3814 — Server | Add the flag',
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
    // Separator row must not be parsed as a data row
    expect(result.failures.some((f) => f.includes('|---|'))).toBe(false)
  })

  it('skips the header row (the row immediately above |---|---|)', () => {
    // The header row "Artifact | Section | ..." must not be treated as a data entry.
    // If it were, validators that check cell values (e.g. disposition, status) would fail
    // because "Artifact" is not a valid disposition value.
    const content = `## Context Artifact Coverage Audit
| Artifact | Section | Disposition | Mapped Plan Section | Checkpoint | Notes |
|---|---|---|---|---|---|
| context/jira_issue_FEAT-1.md | ## Feature Summary | consumed | Core Functional Flows | pass | ok |
`
    // Required entry is present in the data row — if the header row were also parsed,
    // there would be an extra phantom entry for "Artifact::Section" which is harmless
    // here, but downstream validators that enforce status values would fail.
    // Verify: no failure about header-cell values being invalid dispositions.
    const result = validateContextCoverageAudit(content, [
      'context/jira_issue_FEAT-1.md::## Feature Summary',
    ])
    expect(result.failures.every((f) => !f.includes('Artifact'))).toBe(true)
    expect(result.failures).toHaveLength(0)
  })
})

describe('validateSectionReviewChecklist — standard markdown format (Fix 1)', () => {
  const CANONICAL = [
    'EndToEnd', 'Core Functional Flows', 'X-Func', 'Error Handling / Recovery',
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

describe('validateCoveragePreservationAudit — standard markdown table rows (Fix 1, strict table)', () => {
  it('accepts standard markdown table format with header + separator + data rows', () => {
    const scenario = `- Import File Enabled State
    * Import file button is enabled when valid file selected <P1>
        - Open the import dialog
            - Select a valid file
                - Confirm the import button is enabled`
    const before = `## Feature QA Plan\n${scenario}`
    const after = `## Feature QA Plan\n${scenario}`

    const reviewNotes = `## Coverage Preservation Audit
| Scenario | Prior Status | Current Status | Evidence | Disposition | Reason |
|---|---|---|---|---|---|
| Import File Enabled State | preserved | preserved | source | pass | unchanged |
`
    const result = validateCoveragePreservationAudit(reviewNotes, before, after)
    expect(result.failures).toHaveLength(0)
  })
})

describe('validateReviewDelta — standard markdown table in Blocking Findings Resolution (Fix 1, strict table)', () => {
  it('accepts standard markdown table for Blocking Findings Resolution with no blocking findings', () => {
    const content = `## Blocking Findings Resolution
| Finding | Scenario | Description | Impact | Status |
|---|---|---|---|---|

## Advisory Findings Resolution
- none

## Verdict After Refactor
- accept
`
    // Empty standard markdown table (no data rows) + explicit none section should not fail
    // when there are no blocking rows to validate
    const result = validateReviewDelta(content)
    // The blocking section has a header+separator but no data rows — validator should use
    // the empty section and not crash; only fails if missing rows without none marker.
    // Since there are no blocking rows and no "none" marker, this would normally fail —
    // but the point is that the header row itself must NOT be misread as a data row.
    expect(result.failures.every((f) => !f.includes('| Finding |'))).toBe(true)
  })

  it('accepts standard markdown table rows with valid blocking finding statuses', () => {
    const content = `## Blocking Findings Resolution
| Finding | Scenario | Description | Impact | Status |
|---|---|---|---|---|
| BF-1 | import-dialog | Missing error gate | Prevents test | resolved |

## Advisory Findings Resolution
- none

## Verdict After Refactor
- accept
`
    const result = validateReviewDelta(content)
    // Header row "Finding | Scenario | ..." must not be parsed as a data row with status "Status"
    // (which would be a non-terminal status and fail). Only the data row should be parsed.
    expect(result.failures.every((f) => !f.includes('non-terminal status: status'))).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// Fix 2: hasContradictoryTokens skips when overlap > 0.8
// ---------------------------------------------------------------------------

describe('validateCoveragePreservationAudit — no false positives for equivalent scenarios (Fix 2)', () => {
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
// clarified (retitled) scenario whose STEPS are preserved but whose new title
// falls below the equivalence title-overlap gate (>0.5). A `clarified` status
// means the scenario was intentionally retitled, so preservation must be judged
// on the body, not the title.
// ---------------------------------------------------------------------------

describe('validateCoveragePreservationAudit — clarified retitle with preserved body', () => {
  const beforeScenario = `- EndToEnd
    - End-to-end column-axis metric sort journeys
        * <P2> [error-recovery] Author reopens the sort editor after a degraded report state and completes a new sort
            - Applies to: Library-Report/authoring
                - Open the Advanced Sort Editor on a report whose grid has no existing sort data, then define and apply a new column-axis metric sort
                    - The editor renders without an error and accepts the new definition
                    - The grid columns reorder by the newly defined sort`
  const afterScenario = `- EndToEnd
    - End-to-end column-axis metric sort journeys
        * <P2> [error-recovery] Author defines and applies a new column-axis metric sort after reopening the editor on a report with no prior sort data
            - Applies to: Library-Report/authoring
                - From Common Setup CS-p1-1, opening RPT_ColMetricNoSortData, a Library Report grid with a metric on the column axis and no existing sort data defined
                    - Choose a metric and a row-context option, choose an order, and apply the new column-axis metric sort
                        - The editor renders without an error and accepts the new definition
                        - The grid columns reorder by the newly defined sort`
  const before = `## Feature QA Plan\n${beforeScenario}`
  const after = `## Feature QA Plan\n${afterScenario}`
  const beforePath = 'EndToEnd > End-to-end column-axis metric sort journeys > [error-recovery] Author reopens the sort editor after a degraded report state and completes a new sort'

  it('accepts a clarified row when the body is preserved even though title overlap is below the equivalence gate', () => {
    const reviewNotes = `## Coverage Preservation Audit
| rendered_plan_path | prior_round_status | current_round_status | evidence_source | disposition | reason |
| --- | --- | --- | --- | --- | --- |
| ${beforePath} | preserved | clarified | drafts/qa_plan_phase5a_r1.md — title corrected to match the no-prior-sort-data body | pass | retitled to drop the inaccurate "degraded report state" wording; steps unchanged |
`
    const result = validateCoveragePreservationAudit(reviewNotes, before, after)
    expect(result.failures.filter((f) => f.includes('does not preserve the scenario'))).toEqual([])
  })

  it('still fails a clarified row when the body was NOT preserved (steps genuinely diverged)', () => {
    const divergentAfter = `## Feature QA Plan
- EndToEnd
    - End-to-end column-axis metric sort journeys
        * <P2> [security] Author is blocked from exporting a restricted dashboard by the viewer permission boundary
            - Applies to: Library-Dashboard/consumption
                - Attempt to export a dashboard the viewer lacks permission for
                    - The export is denied and an authorization error is shown`
    const reviewNotes = `## Coverage Preservation Audit
| rendered_plan_path | prior_round_status | current_round_status | evidence_source | disposition | reason |
| --- | --- | --- | --- | --- | --- |
| ${beforePath} | preserved | clarified | drafts/qa_plan_phase5a_r1.md | pass | claims clarified but the steps are unrelated |
`
    const result = validateCoveragePreservationAudit(reviewNotes, before, divergentAfter)
    expect(result.failures.some((f) => f.includes('does not preserve the scenario'))).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// Fix 5: validateReviewDelta verdict section — only first bullet is disposition
// ---------------------------------------------------------------------------

describe('validateReviewDelta — narrative bullets after disposition do not cause failures (Fix 5)', () => {
  const base = `## Blocking Findings Resolution
- none | — | — | no findings | resolved

## Advisory Findings Resolution
- none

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

// ---------------------------------------------------------------------------
// BCIN-7624 regression: accepted-risk with appended reason cell
// ---------------------------------------------------------------------------

describe('validateCheckpointDelta — accepted-risk status with appended reason suffix (BCIN-7624)', () => {
  // The LLM frequently writes the advisory row as:
  //   `- AC-1 | unresolved blocking defect | accepted-risk — reason: regression watch ...`
  // The validator must extract just `accepted-risk` as the terminal status keyword
  // and not the whole string including the trailing reason narrative.
  it('accepts accepted-risk when reason narrative is appended after em dash', () => {
    const content = `## Blocking Checkpoint Resolution
- none | — | — | resolved

## Advisory Checkpoint Resolution
- AC-1 | unresolved blocking defect captured | accepted-risk — reason: regression watch scenarios exist for both defects

## Final Disposition
- accept
`
    const result = validateCheckpointDelta(content)
    expect(result.failures.filter(f => f.includes('non-terminal status')).join('\n')).toBe('')
    expect(result.ok).toBe(true)
  })

  it('accepts accepted-risk when reason is appended with a colon', () => {
    const content = `## Blocking Checkpoint Resolution
- none | — | — | resolved

## Advisory Checkpoint Resolution
- AC-1 | gap | accepted-risk: deferred to next sprint

## Final Disposition
- accept
`
    const result = validateCheckpointDelta(content)
    expect(result.failures.filter(f => f.includes('non-terminal status')).join('\n')).toBe('')
    expect(result.ok).toBe(true)
  })

  it('still rejects a genuinely non-terminal advisory status', () => {
    const content = `## Blocking Checkpoint Resolution
- none | — | — | resolved

## Advisory Checkpoint Resolution
- AC-1 | gap | pending

## Final Disposition
- accept
`
    const result = validateCheckpointDelta(content)
    expect(result.ok).toBe(false)
    expect(result.failures.some(f => f.includes('non-terminal status: pending'))).toBe(true)
  })

  // Regression: the normalizer must not let `bypass-review — reason: x` slip past
  // the reviewer-id / reason gate. The canonical format puts reviewer and reason
  // in separate cells after the bypass-review status cell.
  it('fails when checkpoint bypass-review is collapsed into a single cell with inline reason', () => {
    const content = `## Blocking Checkpoint Resolution
- none | — | — | resolved

## Advisory Checkpoint Resolution
- AC-1 | gap | bypass-review — reason: deferred to next release

## Final Disposition
- accept
`
    const result = validateCheckpointDelta(content)
    expect(result.ok).toBe(false)
    expect(result.failures.some(f => /bypass-review.*reviewer/i.test(f))).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// PR #71 advisory enforcement tests (from merged PR #71)
// ---------------------------------------------------------------------------

// Minimal valid review_delta content with controllable advisory section.
function makeReviewDelta({ advisorySection = '', blockingSection = '- none', verdict = 'accept' } = {}) {
  return [
    '## Blocking Findings Resolution',
    blockingSection,
    '',
    '## Advisory Findings Resolution',
    advisorySection,
    '',
    '## Verdict After Refactor',
    `- ${verdict}`,
  ].join('\n')
}

// Minimal valid review_delta using the old non-blocking heading.
function makeReviewDeltaOldHeading({ advisorySection = '', verdict = 'accept' } = {}) {
  return [
    '## Blocking Findings Resolution',
    '- none',
    '',
    '## Non-Blocking Findings Resolution',
    advisorySection,
    '',
    '## Verdict After Refactor',
    `- ${verdict}`,
  ].join('\n')
}

// Minimal valid review_notes with controllable advisory findings section.
function makeReviewNotes({ advisoryFindings = '' } = {}) {
  return [
    '## Coverage Preservation Audit',
    '',
    '## Advisory Findings',
    advisoryFindings,
  ].join('\n')
}

// Minimal valid checkpoint_delta content with controllable advisory section.
function makeCheckpointDelta({ advisorySection = '', blockingSection = '- none', disposition = 'accept' } = {}) {
  return [
    '## Blocking Checkpoint Resolution',
    blockingSection,
    '',
    '## Advisory Checkpoint Resolution',
    advisorySection,
    '',
    '## Final Disposition',
    `- ${disposition}`,
  ].join('\n')
}

// ─── validateReviewDelta: advisory findings ────────────────────────────────

describe('validateReviewDelta — advisory findings', () => {
  it('passes when advisory section has a resolved row', () => {
    const content = makeReviewDelta({
      advisorySection: '- AF-1 | Added error recovery scenarios | resolved',
    })
    const { ok, failures } = validateReviewDelta(content)
    expect(ok, failures.join('\n')).toBe(true)
  })

  it('passes when advisory section has an acknowledged row', () => {
    const content = makeReviewDelta({
      advisorySection: '- AF-1 | No draft change needed; backend-only scope | acknowledged',
    })
    const { ok, failures } = validateReviewDelta(content)
    expect(ok, failures.join('\n')).toBe(true)
  })

  it('passes when advisory section has an accepted-risk row', () => {
    const content = makeReviewDelta({
      advisorySection: '- AF-2 | i18n advisory inapplicable to backend feature | accepted-risk',
    })
    const { ok, failures } = validateReviewDelta(content)
    expect(ok, failures.join('\n')).toBe(true)
  })

  it('passes when advisory section has explicit none marker', () => {
    const content = makeReviewDelta({ advisorySection: '- none' })
    const { ok, failures } = validateReviewDelta(content)
    expect(ok, failures.join('\n')).toBe(true)
  })

  it('fails when advisory section is absent (no marker)', () => {
    const content = [
      '## Blocking Findings Resolution',
      '- none',
      '',
      '## Verdict After Refactor',
      '- accept',
    ].join('\n')
    const { ok, failures } = validateReviewDelta(content)
    expect(ok).toBe(false)
    expect(failures.some((f) => f.includes('Advisory Findings Resolution'))).toBe(true)
  })

  it('fails when advisory row has open status', () => {
    const content = makeReviewDelta({
      advisorySection: '- AF-1 | Not yet addressed | open',
    })
    const { ok, failures } = validateReviewDelta(content)
    expect(ok).toBe(false)
    expect(failures.some((f) => f.includes('non-terminal status: open'))).toBe(true)
  })

  it('fails when advisory row has deferred status', () => {
    const content = makeReviewDelta({
      advisorySection: '- AF-2 | Pushed to next sprint | deferred',
    })
    const { ok, failures } = validateReviewDelta(content)
    expect(ok).toBe(false)
    expect(failures.some((f) => f.includes('non-terminal status: deferred'))).toBe(true)
  })

  it('fails when advisory row is missing resolution-summary (only 2 cells)', () => {
    const content = makeReviewDelta({
      advisorySection: '- AF-1 | resolved',
    })
    const { ok, failures } = validateReviewDelta(content)
    expect(ok).toBe(false)
    // Row has only 2 cells so minCells=3 means it's not even parsed, falling through to the
    // "must contain at least one row" check since none marker is absent.
    expect(failures.length).toBeGreaterThan(0)
  })

  it('passes when old heading ## Non-Blocking Findings Resolution is used (backward compat)', () => {
    const content = makeReviewDeltaOldHeading({
      advisorySection: '- AF-1 | Addressed in refactor | resolved',
    })
    const { ok, failures } = validateReviewDelta(content)
    expect(ok, failures.join('\n')).toBe(true)
  })

  it('passes when advisory section has mix of resolved and acknowledged rows', () => {
    const content = makeReviewDelta({
      advisorySection: [
        '- AF-1 | Added scenario | resolved',
        '- AF-2 | Not applicable to this flow; acknowledged | acknowledged',
      ].join('\n'),
    })
    const { ok, failures } = validateReviewDelta(content)
    expect(ok, failures.join('\n')).toBe(true)
  })
})

// ─── validatePhase5aAcceptanceGate: advisory gate ─────────────────────────

describe('validatePhase5aAcceptanceGate — advisory gate', () => {
  it('fails when accept verdict and AF-1 has no resolution entry', () => {
    const reviewNotes = makeReviewNotes({
      advisoryFindings: '### AF-1 - Coverage gap in error handling\nSome description.',
    })
    const reviewDelta = makeReviewDelta({
      advisorySection: '- none',
      verdict: 'accept',
    })
    const { ok, failures } = validatePhase5aAcceptanceGate(reviewNotes, reviewDelta)
    expect(ok).toBe(false)
    expect(failures.some((f) => f.includes('AF-1') && f.includes('advisory findings remain unresolved'))).toBe(true)
  })

  it('failure message mentions both heading names', () => {
    const reviewNotes = makeReviewNotes({
      advisoryFindings: '### AF-1 - Coverage gap\nDescription.',
    })
    const reviewDelta = makeReviewDelta({ advisorySection: '- none', verdict: 'accept' })
    const { failures } = validatePhase5aAcceptanceGate(reviewNotes, reviewDelta)
    expect(failures.some((f) => f.includes('Non-Blocking Findings Resolution'))).toBe(true)
  })

  it('passes when accept verdict and all advisory findings have terminal-status entries', () => {
    const reviewNotes = makeReviewNotes({
      advisoryFindings: [
        '### AF-1 - Coverage gap in error handling',
        'Description.',
        '',
        '### AF-2 - i18n advisory',
        'Description.',
      ].join('\n'),
    })
    const reviewDelta = makeReviewDelta({
      advisorySection: [
        '- AF-1 | Added error recovery scenario | resolved',
        '- AF-2 | Inapplicable to backend-only change | accepted-risk',
      ].join('\n'),
      verdict: 'accept',
    })
    const { ok, failures } = validatePhase5aAcceptanceGate(reviewNotes, reviewDelta)
    expect(ok, failures.join('\n')).toBe(true)
  })

  it('passes when return phase5a verdict and advisories are unresolved (gate only fires on accept)', () => {
    const reviewNotes = makeReviewNotes({
      advisoryFindings: '### AF-1 - Some finding\nDescription.',
    })
    const reviewDelta = makeReviewDelta({
      advisorySection: '- none',
      verdict: 'return phase5a',
    })
    const { ok, failures } = validatePhase5aAcceptanceGate(reviewNotes, reviewDelta)
    expect(ok, failures.join('\n')).toBe(true)
  })

  it('passes when review_notes has no ## Advisory Findings section', () => {
    const reviewNotes = '## Coverage Preservation Audit\n\n## Section Review Checklist\n'
    const reviewDelta = makeReviewDelta({ advisorySection: '- none', verdict: 'accept' })
    const { ok, failures } = validatePhase5aAcceptanceGate(reviewNotes, reviewDelta)
    expect(ok, failures.join('\n')).toBe(true)
  })

  it('passes when accept verdict and advisory finding has bypass-review terminal status', () => {
    const reviewNotes = makeReviewNotes({
      advisoryFindings: '### AF-1 - I18n advisory inapplicable to backend feature\nDescription.',
    })
    const reviewDelta = makeReviewDelta({
      advisorySection: '- AF-1 | i18n advisory inapplicable to backend feature | bypass-review | alice | AI hallucination flag on scope-correct content - feature explicitly requires this behavior',
      verdict: 'accept'
    })
    const result = validatePhase5aAcceptanceGate(reviewNotes, reviewDelta)
    expect(result.ok).toBe(true)
  })

  it('fails when accept verdict and bypass-review entry missing reviewer or reason', () => {
    const reviewNotes = makeReviewNotes({
      advisoryFindings: '### AF-1 - I18n advisory inapplicable to backend feature\nDescription.',
    })
    const reviewDelta = makeReviewDelta({
      advisorySection: '- AF-1 | i18n advisory inapplicable to backend feature | bypass-review',
      verdict: 'accept'
    })
    const result = validatePhase5aAcceptanceGate(reviewNotes, reviewDelta)
    expect(result.ok).toBe(false)
    expect(result.failures[0]).toContain('bypass-review entries must include reviewer ID and reason')
  })

  // Regression: bypass-review with inline reason suffix must still require
  // the canonical separate reviewer + reason cells; the normalizer was making
  // these collapsed rows look terminal-and-valid.
  it('fails when bypass-review status is collapsed with inline reason in advisory section', () => {
    const reviewDelta = makeReviewDelta({
      advisorySection: '- AF-1 | i18n advisory inapplicable to backend feature | bypass-review — reason: scope-correct content',
      verdict: 'accept',
    })
    const { ok, failures } = validateReviewDelta(reviewDelta)
    expect(ok).toBe(false)
    expect(failures.some(f => /bypass-review.*reviewer/i.test(f))).toBe(true)
  })
})

// ─── validateCheckpointDelta: advisory checkpoints ────────────────────────

describe('validateCheckpointDelta — advisory checkpoints', () => {
  it('fails when ## Advisory Checkpoint Resolution is absent (no marker)', () => {
    const content = [
      '## Blocking Checkpoint Resolution',
      '- none',
      '',
      '## Final Disposition',
      '- accept',
    ].join('\n')
    const { ok, failures } = validateCheckpointDelta(content)
    expect(ok).toBe(false)
    expect(failures.some((f) => f.includes('Advisory Checkpoint Resolution'))).toBe(true)
  })

  it('fails when advisory checkpoint row has open status', () => {
    const content = makeCheckpointDelta({
      advisorySection: '- AC-1 | Not yet addressed | open',
    })
    const { ok, failures } = validateCheckpointDelta(content)
    expect(ok).toBe(false)
    expect(failures.some((f) => f.includes('non-terminal status: open'))).toBe(true)
  })

  it('passes when all advisory checkpoint rows have terminal statuses', () => {
    const content = makeCheckpointDelta({
      advisorySection: [
        '- AC-1 | Addressed in refactor | resolved',
        '- AC-2 | No action required; backend-only | acknowledged',
      ].join('\n'),
    })
    const { ok, failures } = validateCheckpointDelta(content)
    expect(ok, failures.join('\n')).toBe(true)
  })

  it('passes when advisory checkpoint section has explicit none marker', () => {
    const content = makeCheckpointDelta({ advisorySection: '- none' })
    const { ok, failures } = validateCheckpointDelta(content)
    expect(ok, failures.join('\n')).toBe(true)
  })
})

// ─── latent double-error bug fix ──────────────────────────────────────────

describe('validateReviewDelta — latent double-error bug fix', () => {
  it('produces exactly one failure per blocking finding with a bad status', () => {
    const content = makeReviewDelta({
      advisorySection: '- none',
      blockingSection: '- BF-1 | scenario-001 | Missing error gate | Prevents test | partially_resolved',
    })
    const { failures } = validateReviewDelta(content)
    const blockingFailures = failures.filter((f) => f.includes('partially_resolved'))
    expect(blockingFailures).toHaveLength(1)
  })
})

// ---------------------------------------------------------------------------
// validateSubcategoryCohesion
// ---------------------------------------------------------------------------

describe('validateSubcategoryCohesion', () => {
  const makePhase4a = (subcategories) =>
    `Feature QA Plan (FEAT-1)\n${subcategories
      .map((sub) => `- ${sub}\n    * A scenario <P1>\n        - Open it\n            - Verify it`)
      .join('\n')}\n`

  const makePhase4b = (topLayers) => {
    const lines = ['Feature QA Plan (FEAT-1)']
    for (const [topLayer, subs] of topLayers) {
      lines.push(`- ${topLayer}`)
      for (const sub of subs) {
        lines.push(`    * ${sub}`)
        lines.push(`        - A scenario <P1>`)
        lines.push(`            - Open it`)
        lines.push(`                - Verify it`)
      }
    }
    return lines.join('\n') + '\n'
  }

  it('passes when all subcategories stay under one top layer each', () => {
    const phase4a = makePhase4a(['File Upload States', 'Delimiter Handling'])
    const phase4b = makePhase4b([
      ['Core Functional Flows', ['File Upload States', 'Delimiter Handling']],
    ])
    const { ok, failures } = validateSubcategoryCohesion(phase4a, phase4b)
    expect(ok).toBe(true)
    expect(failures).toHaveLength(0)
  })

  it('fails when a subcategory is split across two top layers', () => {
    const phase4a = makePhase4a(['File Upload States'])
    // Phase 4b puts "File Upload States" under both Core and Error Handling
    const phase4b = [
      'Feature QA Plan (FEAT-1)',
      '- Core Functional Flows',
      '    * File Upload States',
      '        - WAITING state <P1>',
      '            - Trigger import',
      '                - Verify loading message',
      '- Error Handling / Recovery',
      '    * File Upload States',
      '        - ERROR state <P1>',
      '            - Simulate error',
      '                - Verify error message',
    ].join('\n') + '\n'
    const { ok, failures, splitSubcategories } = validateSubcategoryCohesion(phase4a, phase4b)
    expect(ok).toBe(false)
    expect(splitSubcategories).toContain('File Upload States')
    expect(failures.some((f) => f.includes('File Upload States'))).toBe(true)
  })

  it('passes when em-dash variant subcategories go to different top layers', () => {
    const phase4a = makePhase4a([
      'File Type Validation — Supported Types',
      'File Type Validation — Unsupported Extensions',
    ])
    const phase4b = makePhase4b([
      ['Core Functional Flows', ['File Type Validation — Supported Types']],
      ['Error Handling / Recovery', ['File Type Validation — Unsupported Extensions']],
    ])
    const { ok } = validateSubcategoryCohesion(phase4a, phase4b)
    expect(ok).toBe(true)
  })

  it('passes with empty Phase 4a and Phase 4b', () => {
    const { ok, failures } = validateSubcategoryCohesion('', '')
    expect(ok).toBe(true)
    expect(failures).toHaveLength(0)
  })

  it('passes when subcategory is under exactly one top layer', () => {
    const phase4a = makePhase4a(['Upload States'])
    const phase4b = makePhase4b([
      ['Core Functional Flows', ['Upload States']],
    ])
    const { ok } = validateSubcategoryCohesion(phase4a, phase4b)
    expect(ok).toBe(true)
  })

  it('fails when a dash-variant family exists but one variant label is itself split across layers', () => {
    // "Upload States — Error" is a valid em-dash variant, BUT it appears under two top layers.
    // A split variant label is still a violation — the em-dash exception only covers distinct
    // variant labels each going to their own layer, not the same label appearing in multiple layers.
    const phase4a = makePhase4a(['Upload States — Error', 'Upload States — Success'])
    const phase4b = [
      'Feature QA Plan (FEAT-1)',
      '- Core Functional Flows',
      '    * Upload States — Success',
      '        - SUCCESS state <P1>',
      '            - Trigger import',
      '                - Verify success',
      '    * Upload States — Error',
      '        - ERROR state <P1>',
      '            - Trigger error',
      '                - Verify error message',
      '- Error Handling / Recovery',
      '    * Upload States — Error',
      '        - RETRY state <P1>',
      '            - Trigger retry',
      '                - Verify retry',
    ].join('\n') + '\n'
    const { ok, splitSubcategories } = validateSubcategoryCohesion(phase4a, phase4b)
    expect(ok).toBe(false)
    expect(splitSubcategories).toContain('Upload States — Error')
  })
})

// ---------------------------------------------------------------------------
// validateStandardQaChecklist
// ---------------------------------------------------------------------------

describe('validateStandardQaChecklist', () => {
  const makeContent = (topLayers) => {
    const lines = ['Feature QA Plan (FEAT-1)']
    for (const layer of topLayers) {
      lines.push(`- ${layer}`)
      lines.push(`    * A sub item`)
    }
    return lines.join('\n') + '\n'
  }

  // Helper that builds a full-valid plan with all required sub-items present.
  const makeFullContent = ({ hasUi = false } = {}) => {
    const lines = [
      'Feature QA Plan (FEAT-1)',
      '- Platform',
      '    * Workstation',
      '- Upgrade',
      '    * pre26.04',
      '- Pendo',
      '    * Analytics Tracking Verification',
    ]
    if (hasUi) {
      lines.push('- UI Responsive')
      lines.push('    * Mobile View')
      lines.push('    * Tablet View')
    }
    lines.push('- Core Functional Flows')
    lines.push('    * Some scenario')
    return lines.join('\n') + '\n'
  }

  it('passes when all required sections present for user_facing feature', () => {
    const content = makeFullContent()
    const { ok, failures } = validateStandardQaChecklist(content, {
      featureClassification: 'user_facing',
    })
    expect(ok).toBe(true)
    expect(failures).toHaveLength(0)
  })

  it('fails when Platform is missing for user_facing feature', () => {
    const content = makeContent(['Upgrade', 'Pendo'])
    const { ok, failures } = validateStandardQaChecklist(content, {
      featureClassification: 'user_facing',
    })
    expect(ok).toBe(false)
    expect(failures.some((f) => f.includes('Platform'))).toBe(true)
  })

  it('fails when Upgrade is missing for user_facing feature', () => {
    const content = makeContent(['Platform', 'Pendo'])
    const { ok, failures } = validateStandardQaChecklist(content, {
      featureClassification: 'user_facing',
    })
    expect(ok).toBe(false)
    expect(failures.some((f) => f.includes('Upgrade'))).toBe(true)
  })

  it('fails when Pendo is missing for user_facing feature', () => {
    const content = makeContent(['Platform', 'Upgrade'])
    const { ok, failures } = validateStandardQaChecklist(content, {
      featureClassification: 'user_facing',
    })
    expect(ok).toBe(false)
    expect(failures.some((f) => f.includes('Pendo'))).toBe(true)
  })

  it('passes when UI Responsive missing but hasUi is false', () => {
    const content = makeFullContent({ hasUi: false })
    const { ok } = validateStandardQaChecklist(content, {
      featureClassification: 'user_facing',
      hasUi: false,
    })
    expect(ok).toBe(true)
  })

  it('fails when UI Responsive missing and hasUi is true', () => {
    const content = makeFullContent({ hasUi: false }) // no UI Responsive section
    const { ok, failures } = validateStandardQaChecklist(content, {
      featureClassification: 'user_facing',
      hasUi: true,
    })
    expect(ok).toBe(false)
    expect(failures.some((f) => f.includes('UI Responsive'))).toBe(true)
  })

  it('passes for UI Responsive when it is present and hasUi is true', () => {
    const content = makeFullContent({ hasUi: true })
    const { ok } = validateStandardQaChecklist(content, {
      featureClassification: 'user_facing',
      hasUi: true,
    })
    expect(ok).toBe(true)
  })

  it('skips entirely for non_user_facing features', () => {
    const content = makeContent([]) // no sections at all
    const { ok, failures } = validateStandardQaChecklist(content, {
      featureClassification: 'non_user_facing',
    })
    expect(ok).toBe(true)
    expect(failures).toHaveLength(0)
  })

  // --- sub-item validation ---

  it('passes when UI Responsive has Mobile View and Tablet View sub-items', () => {
    const content = makeFullContent({ hasUi: true })
    const { ok } = validateStandardQaChecklist(content, {
      featureClassification: 'user_facing',
      hasUi: true,
    })
    expect(ok).toBe(true)
  })

  it('fails when Platform section is missing required Workstation sub-item', () => {
    const content = [
      'Feature QA Plan (FEAT-1)',
      '- Platform',
      '    * iOS',         // Workstation missing
      '- Upgrade',
      '    * pre26.04',
      '- Pendo',
      '    * Analytics Tracking Verification',
    ].join('\n') + '\n'
    const { ok, failures } = validateStandardQaChecklist(content, {
      featureClassification: 'user_facing',
    })
    expect(ok).toBe(false)
    expect(failures.some((f) => f.includes('Platform') && f.includes('Workstation'))).toBe(true)
  })

  it('fails when Pendo section is missing required Analytics Tracking Verification sub-item', () => {
    const content = [
      'Feature QA Plan (FEAT-1)',
      '- Platform',
      '    * Workstation',
      '- Upgrade',
      '    * pre26.04',
      '- Pendo',
      '    * Some other item',  // Analytics Tracking Verification missing
    ].join('\n') + '\n'
    const { ok, failures } = validateStandardQaChecklist(content, {
      featureClassification: 'user_facing',
    })
    expect(ok).toBe(false)
    expect(failures.some((f) => f.includes('Pendo') && f.includes('Analytics Tracking Verification'))).toBe(true)
  })

  it('fails when UI Responsive is missing Mobile View sub-item', () => {
    const content = [
      'Feature QA Plan (FEAT-1)',
      '- Platform',
      '    * Workstation',
      '- Upgrade',
      '    * pre26.04',
      '- Pendo',
      '    * Analytics Tracking Verification',
      '- UI Responsive',
      '    * Tablet View',  // Mobile View missing
    ].join('\n') + '\n'
    const { ok, failures } = validateStandardQaChecklist(content, {
      featureClassification: 'user_facing',
      hasUi: true,
    })
    expect(ok).toBe(false)
    expect(failures.some((f) => f.includes('UI Responsive') && f.includes('Mobile View'))).toBe(true)
  })

  it('fails when UI Responsive is missing Tablet View sub-item', () => {
    const content = [
      'Feature QA Plan (FEAT-1)',
      '- Platform',
      '    * Workstation',
      '- Upgrade',
      '    * pre26.04',
      '- Pendo',
      '    * Analytics Tracking Verification',
      '- UI Responsive',
      '    * Mobile View',  // Tablet View missing
    ].join('\n') + '\n'
    const { ok, failures } = validateStandardQaChecklist(content, {
      featureClassification: 'user_facing',
      hasUi: true,
    })
    expect(ok).toBe(false)
    expect(failures.some((f) => f.includes('UI Responsive') && f.includes('Tablet View'))).toBe(true)
  })

  it('passes when Upgrade has any sub-item (version-range stub)', () => {
    const content = makeFullContent()
    const { ok } = validateStandardQaChecklist(content, {
      featureClassification: 'user_facing',
    })
    expect(ok).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// validatePhase4bCategoryLayering — standard checklist sections allowed
// ---------------------------------------------------------------------------

describe('validatePhase4bCategoryLayering — standard checklist sections allowed without exception comment', () => {
  const makeValidBlock = (topLayer) => [
    `- ${topLayer}`,
    `    * A sub category`,
    `        - A scenario <P1>`,
    `            - Open it`,
    `                - Verify it`,
  ].join('\n')

  it('allows Platform as a top-level label without exception comment', () => {
    const content = [
      'Feature QA Plan (FEAT-1)',
      makeValidBlock('Core Functional Flows'),
      '- Platform',
      '    * Workstation',
    ].join('\n') + '\n'
    const { failures } = validatePhase4bCategoryLayering(content)
    expect(failures.every((f) => !f.includes('Platform'))).toBe(true)
  })

  it('allows Upgrade as a top-level label without exception comment', () => {
    const content = [
      'Feature QA Plan (FEAT-1)',
      makeValidBlock('Core Functional Flows'),
      '- Upgrade',
      '    * Workstation',
    ].join('\n') + '\n'
    const { failures } = validatePhase4bCategoryLayering(content)
    expect(failures.every((f) => !f.includes('Upgrade'))).toBe(true)
  })

  it('allows Pendo as a top-level label without exception comment', () => {
    const content = [
      'Feature QA Plan (FEAT-1)',
      makeValidBlock('Core Functional Flows'),
      '- Pendo',
      '    * Analytics Tracking Verification',
    ].join('\n') + '\n'
    const { failures } = validatePhase4bCategoryLayering(content)
    expect(failures.every((f) => !f.includes('Pendo'))).toBe(true)
  })

  it('allows UI Responsive as a top-level label without exception comment', () => {
    const content = [
      'Feature QA Plan (FEAT-1)',
      makeValidBlock('Core Functional Flows'),
      '- UI Responsive',
      '    * Mobile View',
    ].join('\n') + '\n'
    const { failures } = validatePhase4bCategoryLayering(content)
    expect(failures.every((f) => !f.includes('UI Responsive'))).toBe(true)
  })

  it('still rejects a truly non-canonical non-standard label without exception comment', () => {
    const content = [
      'Feature QA Plan (FEAT-1)',
      makeValidBlock('Core Functional Flows'),
      '- Random Custom Label',
      '    * Something',
      '        - A scenario <P1>',
      '            - Do something',
      '                - Verify something',
    ].join('\n') + '\n'
    const { failures } = validatePhase4bCategoryLayering(content)
    expect(failures.some((f) => f.includes('Random Custom Label'))).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// validateFinalLayering — standard checklist stubs allowed
// ---------------------------------------------------------------------------

describe('validateFinalLayering — standard checklist stubs allowed without full scenario structure', () => {
  it('allows Platform stub section without P1 scenarios', () => {
    const content = [
      'Feature QA Plan (FEAT-1)',
      '- Core Functional Flows',
      '    * Import Button',
      '        - A scenario <P1>',
      '            - Click it',
      '                - Verify it opens',
      '- Platform',
      '    * Workstation',
    ].join('\n') + '\n'
    const { failures } = validateFinalLayering(content)
    expect(failures.every((f) => !f.includes('Platform'))).toBe(true)
  })

  it('allows Upgrade stub section without P1 scenarios', () => {
    const content = [
      'Feature QA Plan (FEAT-1)',
      '- Core Functional Flows',
      '    * Import Button',
      '        - A scenario <P1>',
      '            - Click it',
      '                - Verify it opens',
      '- Upgrade',
      '    * Workstation',
    ].join('\n') + '\n'
    const { failures } = validateFinalLayering(content)
    expect(failures.every((f) => !f.includes('Upgrade'))).toBe(true)
  })

  it('still requires scenario structure for canonical sections', () => {
    const content = [
      'Feature QA Plan (FEAT-1)',
      '- Core Functional Flows',
      '    * Import Button',
      // missing <P1> scenario — should fail
    ].join('\n') + '\n'
    const { failures } = validateFinalLayering(content)
    expect(failures.some((f) => f.includes('Core Functional Flows'))).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// validateCanonicalLayerCompleteness — left-shifted from Phase 5a review agent
// Catches BCED-4570-style BF-3 (missing canonical layers) at Phase 4b post-validation.
// ---------------------------------------------------------------------------

describe('validateCanonicalLayerCompleteness', () => {
  const allTenLayers = [
    '- EndToEnd',
    '- Core Functional Flows',
    '- X-Func',
    '- Error Handling / Recovery',
    '- Regression / Known Risks',
    '- Compatibility',
    '- Security',
    '- i18n',
    '- Accessibility',
    '- Performance / Resilience',
    '- Out of Scope / Assumptions',
  ].join('\n') + '\n'

  it('passes when all 11 canonical layers are present', () => {
    const { ok, failures } = validateCanonicalLayerCompleteness(allTenLayers)
    expect(ok).toBe(true)
    expect(failures).toHaveLength(0)
  })

  it('fails when Performance / Resilience is missing (BF-3 repro)', () => {
    const content = allTenLayers.replace('- Performance / Resilience\n', '')
    const { ok, failures } = validateCanonicalLayerCompleteness(content)
    expect(ok).toBe(false)
    expect(failures.some((f) => f.includes('Performance / Resilience'))).toBe(true)
  })

  it('fails when Regression / Known Risks is missing', () => {
    const content = allTenLayers.replace('- Regression / Known Risks\n', '')
    const { ok, failures } = validateCanonicalLayerCompleteness(content)
    expect(ok).toBe(false)
    expect(failures.some((f) => f.includes('Regression / Known Risks'))).toBe(true)
  })

  it('skips layers listed in skipLayers option', () => {
    const content = allTenLayers
      .replace('- i18n\n', '')
      .replace('- Accessibility\n', '')
    const { ok, failures } = validateCanonicalLayerCompleteness(content, {
      skipLayers: ['i18n', 'Accessibility'],
    })
    expect(ok).toBe(true)
    expect(failures).toHaveLength(0)
  })

  it('reports every missing layer, not just the first', () => {
    const content = '- Core Functional Flows\n- Compatibility\n'
    const { ok, failures } = validateCanonicalLayerCompleteness(content)
    expect(ok).toBe(false)
    // 11 canonical - 2 present = 9 missing
    expect(failures).toHaveLength(9)
  })

  it('non_user_facing skip list (EndToEnd + i18n + Accessibility) — matches validateE2EMinimum policy', () => {
    // backend-only plan: no EndToEnd, no i18n, no Accessibility — should pass
    const content = [
      '- Core Functional Flows',
      '- X-Func',
      '- Error Handling / Recovery',
      '- Regression / Known Risks',
      '- Compatibility',
      '- Security',
      '- Performance / Resilience',
      '- Out of Scope / Assumptions',
    ].join('\n') + '\n'
    const { ok } = validateCanonicalLayerCompleteness(content, {
      skipLayers: ['EndToEnd', 'i18n', 'Accessibility'],
    })
    expect(ok).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// validateExecutableSteps — all-caps acronym detection (BF-4 from BCED-4570)
// ---------------------------------------------------------------------------

describe('validateExecutableSteps — all-caps acronym detection', () => {
  const wrapStep = (text) => [
    '- Core Functional Flows',
    '    * A sub category',
    '        - A scenario <P1>',
    `            - ${text}`,
    '                - Verify the expected outcome is visible',
  ].join('\n') + '\n'

  it('flags DOM as implementation-heavy (BF-4 repro)', () => {
    const content = wrapStep('Inspect the DOM for the Upload Dashboard button')
    const { failures } = validateExecutableSteps(content)
    expect(failures.some((f) => f.includes('Implementation-heavy wording'))).toBe(true)
  })

  it('flags API as implementation-heavy', () => {
    const content = wrapStep('Check the REST API response payload')
    const { failures } = validateExecutableSteps(content)
    expect(failures.some((f) => f.includes('Implementation-heavy wording'))).toBe(true)
  })

  it('flags CSS, SDK, XSS as implementation-heavy', () => {
    const contentCss = wrapStep('Review the CSS cascade order')
    const contentSdk = wrapStep('Inspect the SDK initialization path')
    const contentXss = wrapStep('Test for XSS injection in the title field')
    expect(validateExecutableSteps(contentCss).failures.some((f) => f.includes('Implementation-heavy wording'))).toBe(true)
    expect(validateExecutableSteps(contentSdk).failures.some((f) => f.includes('Implementation-heavy wording'))).toBe(true)
    expect(validateExecutableSteps(contentXss).failures.some((f) => f.includes('Implementation-heavy wording'))).toBe(true)
  })

  it('does NOT flag substrings like domain, capital, rapid, assess', () => {
    const content = [
      '- Core Functional Flows',
      '    * A sub category',
      '        - A scenario <P1>',
      '            - Use the domain name in the address bar and navigate rapidly',
      '                - Confirm the page title updates to the new capital city',
    ].join('\n') + '\n'
    const { failures } = validateExecutableSteps(content)
    expect(failures.every((f) => !f.includes('Implementation-heavy wording'))).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// validateExecutableSteps — design vocabulary exemption
// ---------------------------------------------------------------------------

describe('validateExecutableSteps — design vocabulary exemption', () => {
  const wrapStep = (text) => [
    '- Core Functional Flows',
    '    * A sub category',
    '        - A scenario <P1>',
    `            - ${text}`,
    '                - Verify the expected outcome is visible',
  ].join('\n') + '\n'

  it('flags camelCase identifiers when no design vocab is supplied', () => {
    const content = wrapStep('Assert layoutMode equals 1 on the new panel')
    const { failures } = validateExecutableSteps(content)
    expect(failures.some((f) => f.includes('Implementation-heavy wording'))).toBe(true)
  })

  it('exempts a camelCase identifier when present in the design vocabulary', () => {
    const content = wrapStep('Assert `layoutMode` equals 1 on the new panel')
    const designVocab = new Set(['layoutMode'])
    const { failures } = validateExecutableSteps(content, { designVocab })
    expect(failures.every((f) => !f.includes('Implementation-heavy wording'))).toBe(true)
  })

  it('exempts a dotted-path identifier when its prefix is in the design vocabulary', () => {
    const content = wrapStep('Assert `box.m` equals m on the destination')
    const designVocab = new Set(['box.m'])
    const { failures } = validateExecutableSteps(content, { designVocab })
    expect(failures.every((f) => !f.includes('Implementation-heavy wording'))).toBe(true)
  })

  it('still flags unrelated camelCase identifiers even when a vocab is provided', () => {
    const content = wrapStep('Assert someUnrelatedThing fires correctly')
    const designVocab = new Set(['layoutMode'])
    const { failures } = validateExecutableSteps(content, { designVocab })
    expect(failures.some((f) => f.includes('Implementation-heavy wording'))).toBe(true)
  })

  it('exempts an all-caps acronym when it is in the design vocabulary', () => {
    const content = wrapStep('Assert the API returns a 200 status code')
    const designVocab = new Set(['API'])
    const { failures } = validateExecutableSteps(content, { designVocab })
    expect(failures.every((f) => !f.includes('Implementation-heavy wording'))).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// validateInternalStateInvariants
// ---------------------------------------------------------------------------

describe('validateInternalStateInvariants', () => {
  it('returns ok with no warnings when designVocab is absent', () => {
    const result = validateInternalStateInvariants('any content')
    expect(result.ok).toBe(true)
    expect(result.warnings.length).toBe(0)
  })

  it('returns ok with a warning when tokens are missing from the draft', () => {
    const draft = 'Assert layoutMode works'
    const designVocab = new Set(['layoutMode', 'box.m', 'VirtualGroup'])
    const result = validateInternalStateInvariants(draft, { designVocab })
    expect(result.ok).toBe(true)
    expect(result.warnings.length).toBe(1)
    expect(result.warnings[0]).toContain('box.m')
    expect(result.warnings[0]).toContain('VirtualGroup')
    expect(result.warnings[0]).not.toContain('layoutMode')
    expect(result.missingTokens).toEqual(['box.m', 'VirtualGroup'])
  })

  it('returns ok with no warnings when every token is present', () => {
    const draft = 'Assert layoutMode and box.m and VirtualGroup all appear'
    const designVocab = new Set(['layoutMode', 'box.m', 'VirtualGroup'])
    const result = validateInternalStateInvariants(draft, { designVocab })
    expect(result.ok).toBe(true)
    expect(result.warnings.length).toBe(0)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// ARCH-2: All exported validators return { ok, failures, warnings } shape
// ─────────────────────────────────────────────────────────────────────────────

describe('ARCH-2: All exported validators return { ok, failures, warnings } shape', () => {
  // Minimal valid inputs per validator — enough to run without crashing
  const CANONICAL_ROWS = [
    'EndToEnd', 'Core Functional Flows', 'X-Func', 'Error Handling / Recovery',
    'Regression / Known Risks', 'Compatibility', 'Security', 'i18n',
    'Accessibility', 'Performance / Resilience', 'Out of Scope / Assumptions',
  ]
  const makeMinimalPlan = () => [
    'Feature QA Plan',
    ...CANONICAL_ROWS.map((layer) => [
      `- ${layer}`,
      '    * Sub category <P1>',
      '        - Scenario title <P1>',
      '            - Navigate to the feature page',
      '                - The page loads successfully',
    ].join('\n')),
  ].join('\n')

  const validatorCalls = {
    validateContextIndex: () => allValidators.validateContextIndex(''),
    validateCoverageLedger: () => allValidators.validateCoverageLedger(''),
    validateScenarioGranularity: () => allValidators.validateScenarioGranularity('', {}),
    validateE2EMinimum: () => allValidators.validateE2EMinimum(makeMinimalPlan()),
    validateExecutableSteps: () => allValidators.validateExecutableSteps(makeMinimalPlan()),
    validateXMindMarkHierarchy: () => allValidators.validateXMindMarkHierarchy(makeMinimalPlan()),
    validateReviewDelta: () => allValidators.validateReviewDelta(''),
    validateUnresolvedStepHandling: () => allValidators.validateUnresolvedStepHandling('', ''),
    validatePhase4aSubcategoryDraft: () => allValidators.validatePhase4aSubcategoryDraft(''),
    validateCanonicalLayerCompleteness: () => allValidators.validateCanonicalLayerCompleteness(makeMinimalPlan()),
    validatePhase4bCategoryLayering: () => allValidators.validatePhase4bCategoryLayering(makeMinimalPlan()),
    validateContextCoverageAudit: () => allValidators.validateContextCoverageAudit('', []),
    validateCoveragePreservationAudit: () => allValidators.validateCoveragePreservationAudit('', '', ''),
    validateDraftCoveragePreservation: () => allValidators.validateDraftCoveragePreservation('x', 'x'),
    validateRoundProgression: () => allValidators.validateRoundProgression({ task: {}, phaseId: 'phase4a', producedDraftPath: '', expectedDraftPath: '' }),
    validatePhase5aAcceptanceGate: () => allValidators.validatePhase5aAcceptanceGate('', ''),
    validateSectionReviewChecklist: () => allValidators.validateSectionReviewChecklist(''),
    validateCheckpointAudit: () => allValidators.validateCheckpointAudit(''),
    validateCheckpointDelta: () => allValidators.validateCheckpointDelta(''),
    validateFinalLayering: () => allValidators.validateFinalLayering(makeMinimalPlan()),
    validateQualityDelta: () => allValidators.validateQualityDelta(''),
    validateSubcategoryCohesion: () => allValidators.validateSubcategoryCohesion('', ''),
    validateStandardQaChecklist: () => allValidators.validateStandardQaChecklist('', {}),
  }

  for (const [name, call] of Object.entries(validatorCalls)) {
    it(`${name} returns { ok: boolean, failures: string[], warnings: string[] }`, () => {
      const result = call()
      expect(typeof result.ok).toBe('boolean')
      expect(Array.isArray(result.failures)).toBe(true)
      expect(result.failures.every((f) => typeof f === 'string')).toBe(true)
      expect(Array.isArray(result.warnings)).toBe(true)
      expect(result.warnings.every((w) => typeof w === 'string')).toBe(true)
    })
  }
})

// ─────────────────────────────────────────────────────────────────────────────
// validateFinalLayering — Gap #5: minScenariosPerCanonical + coverageLedger join
// ─────────────────────────────────────────────────────────────────────────────

function makeLayeredPlan(scenariosPerLayer = 2, rowId = null) {
  const CANONICAL = [
    'EndToEnd', 'Core Functional Flows', 'X-Func', 'Error Handling / Recovery',
    'Regression / Known Risks', 'Compatibility', 'Security', 'i18n',
    'Accessibility', 'Performance / Resilience', 'Out of Scope / Assumptions',
  ]
  const layers = CANONICAL.map((layer) => {
    const scenarios = []
    for (let i = 0; i < scenariosPerLayer; i++) {
      scenarios.push([
        // subcategory: no <P1> tag (validator checks !/<P\d+>/i for subcategory layer)
        `    * Sub category`,
        // scenario: has <P1> tag (validator checks /<P\d+>/i for scenario layer)
        `        - Scenario title ${i + 1}${rowId && i === 0 ? ` ${rowId}` : ''} <P1>`,
        `            - Do something`,
        `                - Result appears`,
      ].join('\n'))
    }
    return `- ${layer}\n${scenarios.join('\n')}`
  })
  return `Feature QA Plan\n${layers.join('\n')}`
}

describe('validateFinalLayering — no options: original behavior preserved (REGRESSION)', () => {
  it('passes a valid canonical plan without options', () => {
    const { ok, failures } = validateFinalLayering(makeLayeredPlan(2))
    expect(failures.filter((f) => !f.includes('minScenarios'))).toHaveLength(0)
    expect(typeof ok).toBe('boolean')
  })
})

describe('validateFinalLayering — minScenariosPerCanonical option', () => {
  it('fails when a canonical layer has fewer scenarios than the minimum', () => {
    const plan = makeLayeredPlan(1) // only 1 scenario per layer
    const { failures } = validateFinalLayering(plan, { minScenariosPerCanonical: 2 })
    expect(failures.some((f) => f.includes('scenario'))).toBe(true)
  })

  it('passes when every canonical layer meets the minimum', () => {
    const plan = makeLayeredPlan(2)
    const { failures } = validateFinalLayering(plan, { minScenariosPerCanonical: 2 })
    expect(failures.filter((f) => f.includes('scenario') && !f.includes('subcategory'))).toHaveLength(0)
  })

  it('opt-out via minScenariosPerCanonical: 0 skips the count check', () => {
    const plan = makeLayeredPlan(0)
    const { failures } = validateFinalLayering(plan, { minScenariosPerCanonical: 0 })
    expect(failures.some((f) => f.includes('at least 0'))).toBe(false)
  })
})

describe('validateFinalLayering — coverageLedger join', () => {
  it('fails when a required analog row is not present in any scenario-layer bullet', () => {
    const plan = makeLayeredPlan(2, null) // no row IDs in plan
    const coverageLedger = {
      candidates: [
        { knowledge_pack_row_id: 'FEAT-999', row_type: 'analog_gate', required_gate: true, status: 'unmapped' },
      ],
    }
    const { failures } = validateFinalLayering(plan, { coverageLedger })
    expect(failures.some((f) => f.includes('FEAT-999'))).toBe(true)
  })

  it('passes when required row IS present in a scenario-layer bullet', () => {
    const plan = makeLayeredPlan(2, 'FEAT-999')
    const coverageLedger = {
      candidates: [
        { knowledge_pack_row_id: 'FEAT-999', row_type: 'analog_gate', required_gate: true, status: 'unmapped' },
      ],
    }
    const { failures } = validateFinalLayering(plan, { coverageLedger })
    expect(failures.some((f) => f.includes('FEAT-999'))).toBe(false)
  })

  it('passes when coverageLedger has zero required rows (no join failures)', () => {
    const plan = makeLayeredPlan(2)
    const coverageLedger = { candidates: [] }
    const { failures } = validateFinalLayering(plan, { coverageLedger })
    // Should be no coverage-join failures when ledger is empty
    expect(failures.filter((f) => f.includes('analog gate'))).toHaveLength(0)
  })

  it('does NOT count a row ID mentioned only in a prose section (not indent-8 scenario line)', () => {
    // Row ID in Out of Scope section header text — should NOT satisfy the join
    const plan = [
      'Feature QA Plan',
      '- EndToEnd',
      '    * Sub cat <P1>',
      '        - Scenario title <P1>',
      '            - Navigate',
      '                - Result',
      '- Out of Scope / Assumptions',
      '    * FEAT-999 is excluded from scope <P1>',
    ].join('\n')
    const coverageLedger = {
      candidates: [
        { knowledge_pack_row_id: 'FEAT-999', row_type: 'analog_gate', required_gate: true, status: 'unmapped' },
      ],
    }
    // The row ID appears in the plan but NOT in a scenario-layer (indent-8) bullet
    // The join should NOT be satisfied
    const { failures } = validateFinalLayering(plan, { coverageLedger })
    expect(failures.some((f) => f.includes('FEAT-999'))).toBe(true)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// validateE2EMinimum — Gap: journey-type diversity advisory
// ─────────────────────────────────────────────────────────────────────────────

function makeE2EPlan(journeyDescriptions = []) {
  const scenarios = journeyDescriptions.map((desc, i) => [
    `    * Sub cat <P1>`,
    `        - ${desc} <P1>`,
    `            - Navigate to the feature`,
    `                - Result appears`,
  ].join('\n')).join('\n')
  return `Feature QA Plan\n- EndToEnd\n${scenarios}\n- Out of Scope / Assumptions\n    * none\n`
}

describe('validateE2EMinimum — journey-type diversity advisory', () => {
  it('produces no warnings when all 3 journey types are present', () => {
    const plan = makeE2EPlan([
      'Happy path complete end-to-end flow',
      'Interruption cancel resume flow',
      'Error recovery after failure',
    ])
    const { warnings } = validateE2EMinimum(plan)
    expect(warnings.filter((w) => w.includes('journey'))).toHaveLength(0)
  })

  it('produces a warning when only happy path is present', () => {
    const plan = makeE2EPlan(['Happy path complete flow'])
    const { warnings } = validateE2EMinimum(plan)
    expect(warnings.some((w) => w.includes('journey'))).toBe(true)
  })

  it('produces a warning when only 2 of 3 journey types are present', () => {
    const plan = makeE2EPlan([
      'Happy path complete flow',
      'Interruption cancel flow',
    ])
    const { warnings } = validateE2EMinimum(plan)
    expect(warnings.some((w) => w.includes('journey'))).toBe(true)
  })

  it('does NOT add journey warnings for non_user_facing classification', () => {
    const plan = makeE2EPlan([])
    const result = validateE2EMinimum(plan, { featureClassification: 'non_user_facing' })
    expect(result.warnings.some((w) => w.includes('journey'))).toBe(false)
  })

  it('does NOT move journey advisory to failures (advisory only)', () => {
    const plan = makeE2EPlan(['Happy path complete flow'])
    const { failures } = validateE2EMinimum(plan)
    expect(failures.some((f) => f.includes('journey'))).toBe(false)
  })

  // Doc-validator alignment: e2e-coverage-rules.md instructs agents to label
  // every E2E scenario with bracketed `[happy-path]`, `[interruption]`, or
  // `[error-recovery]`. The detector must accept that format in addition to
  // the legacy `HappyPath` / `Interruption` / `ErrorRecovery` keywords.
  it('detects bracketed-label format from e2e-coverage-rules.md', () => {
    const plan = makeE2EPlan([
      '[happy-path] Create report from entry point and save to library',
      '[interruption] Resume an interrupted save and confirm the draft persists',
      '[error-recovery] Network drops during save and the user retries via the surfaced recovery banner',
    ])
    const { warnings, failures } = validateE2EMinimum(plan)
    expect(failures.some((f) => f.includes('journey'))).toBe(false)
    expect(warnings.filter((w) => w.includes('journey'))).toHaveLength(0)
  })

  it('still warns when bracketed labels cover only some of the 3 journey types', () => {
    const plan = makeE2EPlan(['[happy-path] Create report from entry point'])
    const { warnings } = validateE2EMinimum(plan)
    expect(warnings.some((w) => w.includes('journey'))).toBe(true)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// validateQualityDelta — Gap #4: diff-aware check
// ─────────────────────────────────────────────────────────────────────────────

const VALID_QUALITY_DELTA = `## Final Layer Audit
- All layers audited

## Few-Shot Rewrite Applications
- Applied rewrite to "Old scenario title" → "New scenario title"

## Verdict
- accept
`

describe('validateQualityDelta — backward compat (no beforeContent/afterContent)', () => {
  it('passes existing valid delta without new options', () => {
    const { ok, failures } = validateQualityDelta(VALID_QUALITY_DELTA)
    expect(ok).toBe(true)
    expect(failures).toHaveLength(0)
  })
})

describe('validateQualityDelta — Gap #4: accept with identical before/after', () => {
  it('fails hard when verdict is accept AND before === after', () => {
    const draft = 'Feature QA Plan\n- EndToEnd\n    * Sub <P1>\n        - Scen <P1>\n'
    const { ok, failures } = validateQualityDelta(VALID_QUALITY_DELTA, {
      beforeContent: draft,
      afterContent: draft,
    })
    expect(ok).toBe(false)
    expect(failures.some((f) => f.includes('identical'))).toBe(true)
  })

  it('passes when before differs from after', () => {
    const before = 'Feature QA Plan\n- EndToEnd\n    * Old sub <P1>\n'
    const after = 'Feature QA Plan\n- EndToEnd\n    * New sub <P1>\n'
    const { failures } = validateQualityDelta(VALID_QUALITY_DELTA, {
      beforeContent: before,
      afterContent: after,
    })
    expect(failures.some((f) => f.includes('identical'))).toBe(false)
  })

  it('does NOT add identical-diff failure when verdict is non-accept (REGRESSION — IRON RULE)', () => {
    // Guard fires only on "accept" verdict; other verdicts (e.g. return phase6) must not add the identical failure
    const draft = 'Feature QA Plan\n- EndToEnd\n    * Sub <P1>\n        - Scen <P1>\n'
    const NON_ACCEPT_DELTA = VALID_QUALITY_DELTA.replace('- accept', '- return phase6')
    const { failures } = validateQualityDelta(NON_ACCEPT_DELTA, {
      beforeContent: draft,
      afterContent: draft,
    })
    expect(failures.some((f) => f.includes('identical'))).toBe(false)
  })
})

describe('validateQualityDelta — Gap #4: rewrite claim not in diff (advisory)', () => {
  it('adds a warning when quoted rewrite claim is unchanged in both drafts', () => {
    const before = 'Feature QA Plan\n- EndToEnd\n    * Old title <P1>\n'
    const after = 'Feature QA Plan\n- EndToEnd\n    * Old title <P1>\n'  // same = "Old title" appears in both
    const deltaWithClaim = `## Final Layer Audit
- All layers audited

## Few-Shot Rewrite Applications
- Applied rewrite to "Old title" → "New title"

## Verdict
- return phase6
`
    // "Old title" exists in BOTH before and after → the claimed rewrite didn't happen
    const { warnings } = validateQualityDelta(deltaWithClaim, {
      beforeContent: before,
      afterContent: after,
    })
    expect(warnings.some((w) => w.includes('Old title'))).toBe(true)
  })

  it('does NOT warn when claim manifests: fragment appears only in before (was removed/rewritten)', () => {
    const before = 'Feature QA Plan\n- EndToEnd\n    * Old title <P1>\n'
    const after = 'Feature QA Plan\n- EndToEnd\n    * New title <P1>\n'  // "Old title" no longer in after
    const deltaWithClaim = `## Final Layer Audit
- All layers audited

## Few-Shot Rewrite Applications
- Applied rewrite to "Old title" → "New title"

## Verdict
- accept
`
    const { warnings } = validateQualityDelta(deltaWithClaim, {
      beforeContent: before,
      afterContent: after,
    })
    expect(warnings.filter((w) => w.includes('Old title'))).toHaveLength(0)
  })
})

// BCIN-7624: phase6 reported the advisory `Rewrite claim for "Verify that" may
// not have been applied` twice but still proceeded with verdict=accept. Make
// unfulfilled rewrite claims a blocking failure when verdict=accept so the
// round must be re-run rather than silently shipping a self-contradicting plan.
describe('validateQualityDelta — Gap #4: unfulfilled rewrite claim blocks accept (BCIN-7624)', () => {
  it('fails when verdict=accept but a quoted rewrite fragment is unchanged in both drafts', () => {
    const before = 'Plan\n    * Verify that the modal closes\n'
    const after = 'Plan\n    * Verify that the modal closes\n'
    const delta = `## Final Layer Audit
- All layers audited

## Few-Shot Rewrite Applications
- Applied rewrite to "Verify that"

## Verdict
- accept
`
    const { ok, failures } = validateQualityDelta(delta, {
      beforeContent: before,
      afterContent: after,
    })
    expect(ok).toBe(false)
    expect(failures.some((f) => f.includes('Verify that') && f.includes('blocks accept'))).toBe(true)
  })

  it('still only warns (not fails) when verdict is not accept', () => {
    const before = 'Plan\n    * Verify that the modal closes\n'
    const after = 'Plan\n    * Verify that the modal closes\n'
    const delta = `## Final Layer Audit
- All layers audited

## Few-Shot Rewrite Applications
- Applied rewrite to "Verify that"

## Verdict
- return phase6
`
    const { ok, failures, warnings } = validateQualityDelta(delta, {
      beforeContent: before,
      afterContent: after,
    })
    expect(ok).toBe(true)
    expect(failures.some((f) => f.includes('Verify that'))).toBe(false)
    expect(warnings.some((w) => w.includes('Verify that'))).toBe(true)
  })

  // Regression: when the rewrite row quotes BOTH source and target text
  // (e.g. `"Old" → "New"`), the target string can legitimately appear in
  // both drafts; treating it as a source fragment falsely blocks accept.
  it('does not block accept when only the target text of a rewrite appears in both drafts', () => {
    const before = 'Plan\n    * Old title (something)\n'
    const after = 'Plan\n    * New title (something)\n'
    const delta = `## Final Layer Audit
- All layers audited

## Few-Shot Rewrite Applications
- Applied rewrite to "Old title" → "New title"

## Verdict
- accept
`
    const { ok, failures } = validateQualityDelta(delta, {
      beforeContent: before,
      afterContent: after,
    })
    // "New title" appears in BOTH drafts (after now, before via "Old title (something)"… actually
    // before does NOT contain "New title" — adjust): ensure check focuses on the SOURCE fragment.
    // Make "New title" appear in both intentionally:
    const before2 = 'Plan\n    * Old title (something)\n    * New title (legitimate prior text)\n'
    const after2 = 'Plan\n    * New title (something)\n    * New title (legitimate prior text)\n'
    const res2 = validateQualityDelta(delta, { beforeContent: before2, afterContent: after2 })
    expect(res2.ok, res2.failures.join('\n')).toBe(true)
    // sanity: the original (single-quoted-target) case should still pass too
    expect(ok, failures.join('\n')).toBe(true)
  })

  it('still blocks accept when the source fragment of a rewrite is unchanged in both drafts', () => {
    const before = 'Plan\n    * Verify that the modal closes\n'
    const after = 'Plan\n    * Verify that the modal closes\n'
    const delta = `## Final Layer Audit
- All layers audited

## Few-Shot Rewrite Applications
- Applied rewrite to "Verify that" → "Confirm that"

## Verdict
- accept
`
    const { ok, failures } = validateQualityDelta(delta, {
      beforeContent: before,
      afterContent: after,
    })
    expect(ok).toBe(false)
    expect(failures.some((f) => f.includes('Verify that') && f.includes('blocks accept'))).toBe(true)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// validateRoundProgression — Gap #3 (PR2): rerun predicate uses rerun_active_for_phase
// ─────────────────────────────────────────────────────────────────────────────

describe('validateRoundProgression — Gap #3: rerun_active_for_phase authoritative predicate', () => {
  it('uses task rerun_active_for_phase instead of return_to_phase during rerun', () => {
    // task says rerun_active_for_phase = phase5a AND task.phase5a_round = 4
    // filesystem has a path with r5 — but produced draft is r5 (advance = good)
    const task = {
      phase5a_round: 4,
      latest_draft_phase: 'phase5a',
      latest_draft_path: 'drafts/qa_plan_phase5a_r4.md',
      return_to_phase: null,
      rerun_active_for_phase: 'phase5a',
    }
    const result = validateRoundProgression({
      task,
      phaseId: 'phase5a',
      producedDraftPath: 'drafts/qa_plan_phase5a_r5.md',
    })
    // r5 > r4 so rerun advance check should pass
    expect(result.failures.filter((f) => f.includes('rerun reused'))).toHaveLength(0)
  })

  it('falls back to return_to_phase when rerun_active_for_phase is not set (REGRESSION)', () => {
    const task = {
      phase5a_round: 1,
      latest_draft_phase: 'phase5a',
      latest_draft_path: 'drafts/qa_plan_phase5a_r1.md',
      return_to_phase: 'phase5a',
      rerun_active_for_phase: '',
    }
    const result = validateRoundProgression({
      task,
      phaseId: 'phase5a',
      producedDraftPath: 'drafts/qa_plan_phase5a_r2.md',
    })
    // r2 > r1 so advance check should pass
    expect(result.failures.filter((f) => f.includes('rerun reused'))).toHaveLength(0)
  })

  it('allows the receipt-pinned current round only for a legacy boundary replay', () => {
    const task = {
      phase5a_round: 5,
      latest_draft_phase: 'phase5a',
      latest_draft_path: 'drafts/qa_plan_phase5a_r5.md',
      rerun_active_for_phase: 'phase5a',
    }
    expect(validateRoundProgression({
      task, phaseId: 'phase5a', producedDraftPath: 'drafts/qa_plan_phase5a_r5.md',
      allowCurrentRoundReplay: true,
    }).ok).toBe(true)
    expect(validateRoundProgression({
      task, phaseId: 'phase5a', producedDraftPath: 'drafts/qa_plan_phase5a_r5.md',
    }).ok).toBe(false)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// G3 — regex tightening regression (MANDATORY Iron Rule test)
// ─────────────────────────────────────────────────────────────────────────────

describe('validateE2EMinimum — tightened journey-type regex', () => {
  it('does not count body text containing "success" as a happy path descriptor line', () => {
    const draft = `FEAT-1 Plan\n\n- EndToEnd\n    - Flow\n        * <P1> A scenario where save completes successfully\n            - Open the editor and save a file\n                - The save operation returns a confirmation\n`
    const result = validateE2EMinimum(draft, { featureClassification: 'user_facing' })
    // Before tightening: hasHappyPath was true (false positive from body text)
    // After tightening: hasHappyPath must be false (no descriptor line present)
    expect(result.warnings).toContain(
      'EndToEnd section does not cover all 3 recommended journey types (happy path, interruption, error-recovery). Consider adding missing journey types.'
    )
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// G-existing — validateJourneyTypeDiversity flag behaviors
// ─────────────────────────────────────────────────────────────────────────────

describe('validateE2EMinimum — requireJourneySynthesisTable flag', () => {
  const draftWith2Types = `FEAT-1 Plan\n\n- EndToEnd\n    - Flow\n        * <P1> Happy Path: open and view\n            - Open the panel\n                - The panel renders\n        * <P1> Interruption: connection drop\n            - Disconnect network\n                - A retry prompt appears\n`

  it('flag=true, <3 types, no table → fail', () => {
    const result = validateE2EMinimum(draftWith2Types, {
      featureClassification: 'user_facing',
      requireJourneySynthesisTable: true,
    })
    expect(result.ok).toBe(false)
    expect(result.failures.some((f) => f.includes('Journey Synthesis Table'))).toBe(true)
  })

  it('flag=true, <3 types, table with N/A justification → advisory warning only', () => {
    const draftWithTable = draftWith2Types + `\n## Journey Synthesis Table\n| open and view | Open panel → View data | N/A | N/A | jira_issue.md §AC | feature has no recovery surface — evidence: no retry defined |\n`
    const result = validateE2EMinimum(draftWithTable, {
      featureClassification: 'user_facing',
      requireJourneySynthesisTable: true,
    })
    expect(result.ok).toBe(true)
    expect(result.warnings.length).toBeGreaterThan(0)
  })

  it('flag=false (default), <3 types → warning only (backward compat)', () => {
    const result = validateE2EMinimum(draftWith2Types, { featureClassification: 'user_facing' })
    expect(result.ok).toBe(true)
    expect(result.warnings.length).toBeGreaterThan(0)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// G4 — validateJourneySynthesisTablePresent
// ─────────────────────────────────────────────────────────────────────────────

describe('validateJourneySynthesisTablePresent', () => {
  it('user_facing + table present + ≥1 row → pass', () => {
    const content = `FEAT-1 Plan\n\n## Journey Synthesis Table\n| journey1 | Open → View | N/A | N/A | jira.md | — |\n`
    const result = validateJourneySynthesisTablePresent(content, { featureClassification: 'user_facing' })
    expect(result.ok).toBe(true)
  })

  it('user_facing + no table → fail', () => {
    const result = validateJourneySynthesisTablePresent('FEAT-1 Plan\n\n- EndToEnd\n', { featureClassification: 'user_facing' })
    expect(result.ok).toBe(false)
    expect(result.failures.some((f) => f.includes('Journey Synthesis Table'))).toBe(true)
  })

  it('user_facing + table present but 0 data rows → fail', () => {
    const content = `FEAT-1 Plan\n\n## Journey Synthesis Table\n| journey_name | happy_path_chain | interruption_chain | recovery_chain | evidence_source | na_justification |\n|---|---|---|---|---|---|\n`
    const result = validateJourneySynthesisTablePresent(content, { featureClassification: 'user_facing' })
    expect(result.ok).toBe(false)
  })

  it('non_user_facing + no table → pass (skip)', () => {
    const result = validateJourneySynthesisTablePresent('FEAT-1 Plan\n', { featureClassification: 'non_user_facing' })
    expect(result.ok).toBe(true)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// G5 — validateJourneySynthesisTablePreservation
// ─────────────────────────────────────────────────────────────────────────────

describe('validateJourneySynthesisTablePreservation', () => {
  const table1 = `## Journey Synthesis Table\n| j1 | Open → View | N/A | N/A | jira.md | — |\n| j2 | Create → Save | Retry | Recover | jira.md | — |\n`
  const table2rows = `## Journey Synthesis Table\n| j1 | Open → View | N/A | N/A | jira.md | — |\n| j2 | Create → Save | Retry | Recover | jira.md | — |\n| j3 | Delete | N/A | N/A | jira.md | — |\n`

  it('identical before/after → pass', () => {
    const r = validateJourneySynthesisTablePreservation(`Plan\n\n${table1}`, `Plan\n\n${table1}`)
    expect(r.ok).toBe(true)
  })

  it('no table in either → pass', () => {
    const r = validateJourneySynthesisTablePreservation('Plan\n', 'Plan\n')
    expect(r.ok).toBe(true)
  })

  it('absent→present (table added) → pass', () => {
    const r = validateJourneySynthesisTablePreservation('Plan\n', `Plan\n\n${table1}`)
    expect(r.ok).toBe(true)
  })

  it('present→absent → fail', () => {
    const r = validateJourneySynthesisTablePreservation(`Plan\n\n${table1}`, 'Plan\n')
    expect(r.ok).toBe(false)
    expect(r.failures.some((f) => f.toLowerCase().includes('removed'))).toBe(true)
  })

  it('row count decreased (3 rows → 2 rows) → fail', () => {
    const before = `Plan\n\n${table2rows}`
    const after = `Plan\n\n${table1}`
    const r = validateJourneySynthesisTablePreservation(before, after)
    expect(r.ok).toBe(false)
    expect(r.failures.some((f) => f.toLowerCase().includes('row'))).toBe(true)
  })

  it('chain references scenario that no longer exists in after-draft → failure (escalated from warning)', () => {
    const beforeDraft = `Plan\n\n- EndToEnd\n    - Flow\n        * <P1> Open report → Edit cell → Save draft\n            - Open the panel\n                - The panel renders\n\n${table1}`
    const afterDraft = `Plan\n\n- EndToEnd\n    - Flow\n        * <P1> View report\n            - Open the panel\n                - The panel renders\n\n${table1}`
    const r = validateJourneySynthesisTablePreservation(beforeDraft, afterDraft)
    // Cluster F: stale chain refs escalated to failures
    expect(r.ok).toBe(false)
    expect(r.failures.length).toBeGreaterThan(0)
    expect(r.warnings.length).toBe(0)
  })

  it('reports stale chain refs as failures with fuzzy-match suggestion', () => {
    const jstTable = `## Journey Synthesis Table\n| Subscription Flow | Open subscription blade → Close blade | N/A | N/A | jira.md | — |\n`
    const beforeDraft = `Plan\n\n- EndToEnd\n    - Flow\n        * <P1> Open subscription blade\n            - Step\n                - Done\n\n        * <P1> Close blade\n            - Step\n                - Done\n\n${jstTable}`
    const afterDraft = `Plan\n\n- EndToEnd\n    - Flow\n        * <P1> Open Personal View blade\n            - Step\n                - Done\n\n        * <P1> Close blade\n            - Step\n                - Done\n\n${jstTable}`
    const r = validateJourneySynthesisTablePreservation(beforeDraft, afterDraft)
    expect(r.ok).toBe(false)
    expect(r.failures.some((f) => f.includes('Open subscription blade'))).toBe(true)
    expect(r.failures.some((f) => f.includes('Open Personal View blade'))).toBe(true)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// P1b pre-landing finding — stripPriorityTag was trailing-only while production
// plans (5.4b) put the <P#> tag LEADING the scenario text. parseDraftScenarioEntries
// then kept "<P1> " embedded in `.title`/`.path`, so a P1→P2 re-prioritization with no
// other rename changed the tag-stripped comparison key and could false-fail
// validateDraftCoveragePreservation as a "silent coverage regression" even though the
// scenario is still there, just re-prioritized. Repro requires a title whose non-tag
// words are all short/stopwords (tokenizeReference filters tokens < 4 chars), so the
// title-equivalence fallback's token-overlap check also has nothing to match on.
// ─────────────────────────────────────────────────────────────────────────────

describe('validateDraftCoveragePreservation — LEADING <P#> tag survives re-prioritization (P1b)', () => {
  it('does not false-fail a P1→P2 re-prioritization of a LEADING-tag scenario as a silent coverage regression', () => {
    const before = [
      '- EndToEnd',
      '    - Sub',
      '        * <P1> Go Up',
      '            - Do it',
      '                - Works',
    ].join('\n')
    const after = [
      '- EndToEnd',
      '    - Sub',
      '        * <P2> Go Up',
      '            - Do it',
      '                - Works',
    ].join('\n')
    const result = validateDraftCoveragePreservation(before, after)
    expect(result.ok).toBe(true)
    expect(result.failures).toEqual([])
  })

  it('parseDraftScenarioEntries strips a LEADING tag from title/path just like a trailing one', () => {
    const leading = allValidators.parseDraftScenarioEntries(
      '- EndToEnd\n    - Sub\n        * <P1> Go Up\n            - Do it\n'
    )[0]
    const trailing = allValidators.parseDraftScenarioEntries(
      '- EndToEnd\n    - Sub\n        * Go Up <P1>\n            - Do it\n'
    )[0]
    expect(leading.title).toBe('Go Up')
    expect(leading.path).toBe('EndToEnd > Sub > Go Up')
    expect(trailing.title).toBe('Go Up')
    expect(trailing.path).toBe('EndToEnd > Sub > Go Up')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// G6 — parseJourneySynthesisTableRows helper
// ─────────────────────────────────────────────────────────────────────────────

describe('parseJourneySynthesisTableRows', () => {
  it('parses a well-formed 6-column row', () => {
    const sectionContent = `| Edit report | Open → Edit → Save | Network drop → Retry | Fails → Draft preserved | jira.md §AC | — |`
    const rows = parseJourneySynthesisTableRows(sectionContent)
    expect(rows).toHaveLength(1)
    expect(rows[0].journey_name).toBe('Edit report')
    expect(rows[0].happy_path_chain).toBe('Open → Edit → Save')
    expect(rows[0].na_justification).toBe('—')
  })

  it('4-column row → missing trailing cells treated as empty strings', () => {
    const sectionContent = `| journey1 | Open | N/A | N/A |`
    const rows = parseJourneySynthesisTableRows(sectionContent)
    expect(rows).toHaveLength(1)
    expect(rows[0].evidence_source).toBe('')
    expect(rows[0].na_justification).toBe('')
  })

  it('8-column row → extras folded into last cell', () => {
    const sectionContent = `| j1 | a | b | c | d | e | extra1 | extra2 |`
    const rows = parseJourneySynthesisTableRows(sectionContent)
    expect(rows).toHaveLength(1)
    expect(rows[0].na_justification).toBe('e | extra1 | extra2')
  })

  it('malformed row (no leading pipe) → skipped, no throw', () => {
    const sectionContent = `not a row\n| j1 | a | b | c | d | e |`
    let rows
    expect(() => { rows = parseJourneySynthesisTableRows(sectionContent) }).not.toThrow()
    expect(rows).toHaveLength(1)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// G-inv — validateArtifactInventoryCoverage
// ─────────────────────────────────────────────────────────────────────────────

describe('validateArtifactInventoryCoverage', () => {
  // The Artifact Inventory enumerates one `- ## heading` sub-bullet per (artifact, ## section)
  // pair. Those pairs are audited one-per-row in ## Context Artifact Coverage Audit. The
  // ## Section Review Checklist is a DIFFERENT axis (one row per canonical top-layer of the
  // plan, per phase5a contract) and must NOT count toward the inventory↔coverage correspondence.
  const makeReviewNotes = (inventoryLines, sectionAuditCount, { documentRows = 0, checklistRows = 0 } = {}) => {
    const inventory = `## Artifact Inventory\n${inventoryLines}`
    const sectionRows = Array.from({ length: sectionAuditCount }, (_, i) =>
      `| artifact.md | ## Section ${i + 1} | consumed | Flow | traced | ok |`
    )
    const docRows = Array.from({ length: documentRows }, (_, i) =>
      `| doc${i + 1}.json | (document) | consumed | Flow | traced | heading-less |`
    )
    const audit = [
      '## Context Artifact Coverage Audit',
      '| artifact_path | artifact_section | disposition | mapped_plan_section | checkpoint | notes |',
      '| --- | --- | --- | --- | --- | --- |',
      ...sectionRows,
      ...docRows,
    ].join('\n')
    const checklist = [
      '## Section Review Checklist',
      '| section | checkpoint | status | evidence | required_action |',
      '| --- | --- | --- | --- | --- |',
      ...Array.from({ length: checklistRows }, (_, i) =>
        `| Layer ${i + 1} | Checkpoint ${i + 1} | pass | ev | none |`),
    ].join('\n')
    return `${inventory}\n\n${audit}\n\n${checklist}\n`
  }

  it('inventory_count == section audit count → pass', () => {
    const notes = makeReviewNotes('- artifact.md\n  - ## Section 1\n  - ## Section 2\n', 2)
    expect(validateArtifactInventoryCoverage(notes).ok).toBe(true)
  })

  it('inventory_count > section audit count → fail (missing coverage rows)', () => {
    const notes = makeReviewNotes('- artifact.md\n  - ## Section 1\n  - ## Section 2\n  - ## Section 3\n', 2)
    const r = validateArtifactInventoryCoverage(notes)
    expect(r.ok).toBe(false)
    expect(r.failures.some((f) => f.toLowerCase().includes('missing'))).toBe(true)
  })

  it('inventory_count < section audit count → fail (phantom rows)', () => {
    const notes = makeReviewNotes('- artifact.md\n  - ## Section 1\n', 3)
    const r = validateArtifactInventoryCoverage(notes)
    expect(r.ok).toBe(false)
    expect(r.failures.some((f) => f.toLowerCase().includes('phantom'))).toBe(true)
  })

  it('(document) audit rows are excluded from the count (heading-less files carry no inventory sub-bullet)', () => {
    // 2 real-section sub-bullets, 2 real-section audit rows, plus 3 heading-less (document) rows.
    const notes = makeReviewNotes('- artifact.md\n  - ## Section 1\n  - ## Section 2\n', 2, { documentRows: 3 })
    expect(validateArtifactInventoryCoverage(notes).ok).toBe(true)
  })

  it('Section Review Checklist rows do NOT inflate the coverage count (dimensional-axis regression)', () => {
    // 2 inventory sub-bullets, 2 section audit rows, and 10 canonical top-layer checklist rows.
    // The checklist axis must be ignored — summing it would falsely report phantom rows.
    const notes = makeReviewNotes('- artifact.md\n  - ## Section 1\n  - ## Section 2\n', 2, { checklistRows: 10 })
    expect(validateArtifactInventoryCoverage(notes).ok).toBe(true)
  })

  it('missing ## Artifact Inventory section → fail with clear message', () => {
    const notes = `## Context Artifact Coverage Audit\n| artifact.md | ## Section 1 | consumed | Flow | traced | ok |\n`
    const r = validateArtifactInventoryCoverage(notes)
    expect(r.ok).toBe(false)
    expect(r.failures.some((f) => f.toLowerCase().includes('inventory'))).toBe(true)
  })

  it('regression: zero-indent section bullet (- ## heading) is counted', () => {
    // Adversarial finding: \\s+ required at least 1 leading space; \\s* allows 0
    const notes = [
      '## Artifact Inventory',
      '- artifact.md',
      '- ## Section A',
      '',
      '## Context Artifact Coverage Audit',
      '| artifact_path | artifact_section | disposition | mapped_plan_section | checkpoint | notes |',
      '| --- | --- | --- | --- | --- | --- |',
      '| artifact.md | ## Section A | consumed | Flow | traced | ok |',
    ].join('\n')
    expect(validateArtifactInventoryCoverage(notes).ok).toBe(true)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// G8 — runPhase wiring — validateE2EMinimum flag check
// ─────────────────────────────────────────────────────────────────────────────

describe('runPhase wiring — validateE2EMinimum flag check', () => {
  it('user_facing phase6 draft missing table now blocks (requireJourneySynthesisTable=true)', async () => {
    const { validateE2EMinimum } = await import('../../lib/reviewContracts/qaPlanValidators.mjs')
    const draftWith2Types = `Plan\n\n- EndToEnd\n    - Flow\n        * <P1> Happy Path: open and view\n            - Open the panel\n                - The panel renders\n        * <P1> Interruption: network drop\n            - Disconnect network\n                - Retry prompt appears\n`
    const result = validateE2EMinimum(draftWith2Types, {
      featureClassification: 'user_facing',
      requireJourneySynthesisTable: true,
    })
    expect(result.ok).toBe(false)
  })
})

describe('draft Usage prohibition', () => {
  it('fails when a generated draft contains ## Usage', () => {
    const content = `Plan

- EndToEnd
    - Main flow
        * <P1> Open and save
            - Open the page
            - Confirm the save succeeds

## Usage
- input_tokens: 1
`
    const result = validateNoDraftUsageSection(content)
    expect(result.ok).toBe(false)
    expect(result.failures[0]).toContain('Draft markdown must not contain ## Usage')
  })

  it('passes when draft has no ## Usage section', () => {
    const result = validateNoDraftUsageSection('# Plan\n\n- EndToEnd\n')
    expect(result.ok).toBe(true)
    expect(result.failures).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// Bug #3: validatePhase4aSubcategoryDraft — Explicit Exclusions exemption
// ---------------------------------------------------------------------------

describe('validatePhase4aSubcategoryDraft — Explicit Exclusions exemption (Bug #3)', () => {
  const MINIMAL_VALID_PHASE4A = `
## Subcategory A
- <P1> Scenario one
    - Open the dashboard from a Library card.
        - The dashboard renders with all panels.
`

  it('passes a draft whose only extra top-level bullets are in the exclusions section', () => {
    const draft = MINIMAL_VALID_PHASE4A + `
## Explicit Exclusions

- Authoring-mode bookmark creation is deferred to Phase 2.
- Batch / multi-select convert is deferred.
- Report-type Personal View open is out of scope.
`
    const result = validatePhase4aSubcategoryDraft(draft)
    expect(result.ok).toBe(true)
    expect(result.failures).toEqual([])
  })

  it('still fails when a NON-exclusion top-level bullet is missing a scenario layer', () => {
    const draft = MINIMAL_VALID_PHASE4A + `

- Missing scenario here

## Explicit Exclusions

- Authoring-mode is deferred.
`
    const result = validatePhase4aSubcategoryDraft(draft)
    expect(result.ok).toBe(false)
    expect(result.failures.some((f) => f.includes('missing a scenario layer'))).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// Bug #4: validateExecutableSteps — camelCase product name allow-list
// ---------------------------------------------------------------------------

describe('validateExecutableSteps — camelCase product name allow-list (Bug #4)', () => {
  // Minimal structure that satisfies validateExecutableSteps structural requirements:
  // indent 8  → triggers hasCamelCaseImplementationToken check
  // indent 12 → counted as atomic action step (>= 12 required)
  // indent 16 → counted as observable expected outcome (>= 16 required)
  const mkDraft = (actionLine) => `
- Topic
        ${actionLine}
            - Perform the relevant interaction.
                - The expected result renders correctly.
`

  it('does not flag iPhone in an action step', () => {
    const result = validateExecutableSteps(mkDraft('- Sign in to Library Mobile on iPhone or iPad as the owner.'))
    const camelFailures = (result.failures || []).filter(
      (f) => f.includes('Implementation-heavy wording') && (f.includes('iPhone') || f.includes('iPad')),
    )
    expect(camelFailures).toEqual([])
  })

  it('does not flag iPad in an action step', () => {
    const result = validateExecutableSteps(mkDraft('- Open the Library app on iPad and navigate to the subscription blade.'))
    const camelFailures = (result.failures || []).filter(
      (f) => f.includes('Implementation-heavy wording') && f.includes('iPad'),
    )
    expect(camelFailures).toEqual([])
  })

  it('does not flag MicroStrategy in an action step', () => {
    const result = validateExecutableSteps(mkDraft('- Sign in to MicroStrategy Library with valid credentials.'))
    const camelFailures = (result.failures || []).filter(
      (f) => f.includes('Implementation-heavy wording') && f.includes('MicroStrategy'),
    )
    expect(camelFailures).toEqual([])
  })

  it('still flags genuine camelCase tokens like saveStateToLocalStorage', () => {
    const result = validateExecutableSteps(mkDraft('- Call saveStateToLocalStorage before navigating away.'))
    const camelFailures = (result.failures || []).filter((f) => f.includes('Implementation-heavy wording'))
    expect(camelFailures.length).toBeGreaterThan(0)
  })
})

// ---------------------------------------------------------------------------
// Item 005 (composition defect, items 001 x 003): `Iterates:` / `Applies to:`
// metadata lines are byte-pinned declaration grammar (ADR-0018,
// phaseDescriptions/iteratesGrammar.mjs), not prose action steps. Their values
// MUST appear byte-verbatim — spineCoverageValidator.mjs proves each spine
// dimension value with an exact Set.has() match against coverage_spine.json —
// and spine/capability-matrix values are legitimately camelCase (DateTime,
// BigDecimal, ...). The implementation-heavy-wording lint must skip these
// lines entirely; the exemption is by line-shape construction, never by value.
// ---------------------------------------------------------------------------

describe('validateExecutableSteps — Iterates/Applies-to pinned-grammar exemption (item 005)', () => {
  // Same minimal structure as the allow-list block above: the metadata line sits
  // at indent 8 (exactly where the live BCIN-8337 shard drafts carry it), inside
  // a scenario that satisfies the structural action/outcome requirements.
  const mkDraftWithMeta = (metaLine) => `
- Topic
    * <P2> Sort by metric data type on rows — DateTime
        - Applies to: Library-Report/authoring
        ${metaLine}
            - Perform the relevant interaction.
                - The expected result renders correctly.
`

  it('does not flag a camelCase spine value (DateTime) on an Iterates: line', () => {
    const result = validateExecutableSteps(mkDraftWithMeta('- Iterates: metric-data-type-rows = DateTime'))
    const camelFailures = (result.failures || []).filter((f) => f.includes('Implementation-heavy wording'))
    expect(camelFailures).toEqual([])
  })

  it('does not flag camelCase values in a multi-value Iterates: list (BigDecimal; DateTime)', () => {
    const result = validateExecutableSteps(mkDraftWithMeta('- Iterates: metric-data-type-rows = BigDecimal; DateTime'))
    const camelFailures = (result.failures || []).filter((f) => f.includes('Implementation-heavy wording'))
    expect(camelFailures).toEqual([])
  })

  it('does not flag a camelCase coordinate on an Applies to: line', () => {
    const result = validateExecutableSteps(mkDraftWithMeta('- Applies to: LibraryWeb-Dossier/authoring; Library-Report/consumption'))
    const camelFailures = (result.failures || []).filter((f) => f.includes('Implementation-heavy wording'))
    expect(camelFailures).toEqual([])
  })

  it('does not flag an all-caps acronym-shaped spine value (HTML/CSS) on an Iterates: line', () => {
    const result = validateExecutableSteps(mkDraftWithMeta('- Iterates: export-format = CSS'))
    const camelFailures = (result.failures || []).filter((f) => f.includes('Implementation-heavy wording'))
    expect(camelFailures).toEqual([])
  })

  it('REGRESSION: still flags camelCase jargon on a genuine action step in the same scenario', () => {
    const result = validateExecutableSteps(mkDraftWithMeta('- Call saveStateToLocalStorage before sorting.'))
    const camelFailures = (result.failures || []).filter((f) => f.includes('Implementation-heavy wording'))
    expect(camelFailures.length).toBeGreaterThan(0)
  })

  it('REGRESSION: a prose step merely MENTIONING Iterates mid-sentence is not exempt', () => {
    const result = validateExecutableSteps(mkDraftWithMeta('- Open the Iterates: panel and call saveStateToLocalStorage.'))
    const camelFailures = (result.failures || []).filter((f) => f.includes('Implementation-heavy wording'))
    expect(camelFailures.length).toBeGreaterThan(0)
  })
})

// ---------------------------------------------------------------------------
// Cluster C — validateCoverageLedger column-count mismatch diagnostic
// ---------------------------------------------------------------------------

describe('validateCoverageLedger — column-count mismatch diagnostic', () => {
  const FOUR_COL_TABLE = [
    '## Scenario Mapping Table',
    '| scenario id | mapped candidate | recommended section | priority |',
    '| --- | --- | --- | --- |',
    '| S1 | C1 | Happy path | P1 |',
    '| S2 | C1 | Error path | P2 |',
    '| S3 | C2 | Happy path | P1 |',
  ].join('\n')

  const FIVE_COL_TABLE = [
    '## Scenario Mapping Table',
    '| scenario id | mapped candidate | mapped capability | recommended section | priority |',
    '| --- | --- | --- | --- | --- |',
    '| S1 | C1 | Dashboard load | Happy path | P1 |',
  ].join('\n')

  it('surfaces column-count mismatch when 4-cell rows present', () => {
    const result = allValidators.validateCoverageLedger(FOUR_COL_TABLE)
    expect(result.ok).toBe(false)
    const errMsg = result.failures.join('\n')
    expect(errMsg).toContain('5 cells')
    expect(errMsg).toContain('scenario id | mapped candidate | mapped capability | recommended section | priority')
  })

  it('passes when the Scenario Mapping Table has the correct 5-column shape', () => {
    const result = allValidators.validateCoverageLedger(FIVE_COL_TABLE)
    // No column-count error — only possible missing-candidates error (none required here)
    const colErrors = (result.failures || []).filter((f) => f.includes('5 cells'))
    expect(colErrors).toHaveLength(0)
  })
})
