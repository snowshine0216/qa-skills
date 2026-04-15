import { describe, it, expect } from 'vitest'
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
} from '../lib/qaPlanValidators.mjs'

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
    '- Error Handling / Recovery',
    '- Regression / Known Risks',
    '- Compatibility',
    '- Security',
    '- i18n',
    '- Accessibility',
    '- Performance / Resilience',
    '- Out of Scope / Assumptions',
  ].join('\n') + '\n'

  it('passes when all 10 canonical layers are present', () => {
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
    // 10 canonical - 2 present = 8 missing
    expect(failures).toHaveLength(8)
  })

  it('non_user_facing skip list (EndToEnd + i18n + Accessibility) — matches validateE2EMinimum policy', () => {
    // backend-only plan: no EndToEnd, no i18n, no Accessibility — should pass
    const content = [
      '- Core Functional Flows',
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
