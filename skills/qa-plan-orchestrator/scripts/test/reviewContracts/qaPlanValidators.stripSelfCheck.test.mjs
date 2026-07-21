import { describe, it, expect } from 'vitest'
import {
  stripSelfCheckSection,
  validatePhase4aSubcategoryDraft,
} from '../../lib/reviewContracts/qaPlanValidators.mjs'

describe('stripSelfCheckSection — defensive removal of leaked pre-flight checklists', () => {
  it('strips a trailing ## Final Self-Check section', () => {
    const input = `# Plan

- Login
    * <P1> Sign in works
        - Open the login page
            - Enter valid credentials
                - Click Sign in
                    - Home screen loads

## Final Self-Check
- [ ] All scenarios have a priority tag
- [ ] All chains use Unicode arrows
`
    const out = stripSelfCheckSection(input)
    expect(out).not.toContain('## Final Self-Check')
    expect(out).not.toContain('[ ] All scenarios have a priority tag')
    // Preserves the body
    expect(out).toContain('Sign in works')
  })

  it('strips a trailing ## Self-Check section', () => {
    const input = `# Plan

- Login
    * <P1> Sign in works
        - Open the login page
            - Enter creds
                - Click Sign in
                    - Home loads

## Self-Check
- [ ] sanity item
`
    const out = stripSelfCheckSection(input)
    expect(out).not.toContain('## Self-Check')
    expect(out).not.toContain('sanity item')
  })

  it('strips a trailing ## Pre-Flight Check section', () => {
    const input = `# Plan

- Login
    * <P1> Sign in works
        - step
            - step
                - step
                    - outcome

## Pre-Flight Check
- [ ] anything
`
    const out = stripSelfCheckSection(input)
    expect(out).not.toContain('## Pre-Flight Check')
  })

  it('is idempotent and a no-op when no self-check section is present', () => {
    const input = `# Plan

- Login
    * <P1> Sign in works
        - step
            - step
                - step
                    - outcome
`
    const out1 = stripSelfCheckSection(input)
    const out2 = stripSelfCheckSection(out1)
    expect(out1).toBe(out2)
    expect(out1.trim()).toContain('Sign in works')
  })

  it('does not strip headings that merely contain "Self-Check" as a substring of other text', () => {
    const input = `# Plan

- Login
    * <P1> Sign in works
        - step
            - step
                - step
                    - outcome

## Final Self-Check Notes for Reviewers
This section has a related name but is not the leaked agent checklist.
`
    const out = stripSelfCheckSection(input)
    // The wider heading should survive (anchored exact-heading match)
    expect(out).toContain('## Final Self-Check Notes for Reviewers')
    expect(out).toContain('related name')
  })
})

describe('validatePhase4aSubcategoryDraft — Self-Check leakage no longer fails the draft', () => {
  // Reproduces the BCED-4819 failure mode: agent copied its own pre-flight checklist
  // into a trailing `## Final Self-Check` section. Before the fix, the bullets inside
  // the leaked section were parsed as orphan subcategories and the draft failed with
  // "block is missing a scenario layer". After the fix, the section is stripped before
  // validation and the draft passes.
  const draft = `# Feature QA Plan (FEAT-1)

| Field | Value |
| --- | --- |
| Feature | Test |
| Target Release | 1.0 |

## Pre-Requisites

No additional fixtures required — the feature exercises existing project objects.

- Login
    * <P1> Sign in works
        - Open the login page
            - Enter valid credentials
                - Click Sign in
                    - The home screen loads with the user banner visible

## Final Self-Check
- [ ] All scenarios have a priority tag
- [ ] All chains use Unicode arrows
- [ ] Journey Synthesis Table is present with at least one data row
`

  it('passes structural validation after stripping the leaked self-check section', () => {
    const result = validatePhase4aSubcategoryDraft(draft)
    // We do not assert ok=true (the canonical layer/E2E gates may add other failures),
    // but the "missing scenario layer" diagnostic must NOT mention the self-check
    // checkbox bullets — those should have been stripped out before scanning.
    const offendingMessages = result.failures.filter((m) =>
      m.includes('Final Self-Check') || m.includes('All scenarios have a priority tag'),
    )
    expect(offendingMessages).toEqual([])
  })

  it('emits a warning when a leaked self-check section is stripped', () => {
    const result = validatePhase4aSubcategoryDraft(draft)
    const stripWarnings = result.warnings.filter((w) => w.includes('leaked self-check section'))
    expect(stripWarnings.length).toBeGreaterThan(0)
  })

  it('does not emit a strip warning when the draft contains no self-check section', () => {
    const clean = `# Feature QA Plan (FEAT-1)

| Field | Value |
| --- | --- |
| Feature | Test |
| Target Release | 1.0 |

## Pre-Requisites

No additional fixtures required.

- Login
    * <P1> Sign in works
        - Open the login page
            - Enter valid credentials
                - Click Sign in
                    - Home screen loads
`
    const result = validatePhase4aSubcategoryDraft(clean)
    const stripWarnings = result.warnings.filter((w) => w.includes('leaked self-check section'))
    expect(stripWarnings).toEqual([])
  })
})
