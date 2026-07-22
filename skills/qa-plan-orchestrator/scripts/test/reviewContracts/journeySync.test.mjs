import { describe, it, expect } from 'vitest'
import { findStaleChainTitles, detectScenarioTableColumnMismatch } from '../../lib/reviewContracts/journeySync.mjs'

// Draft where "Open subscription blade" was renamed to "Open Personal View blade"
// but the JST chain still references the old title.
const DRAFT_RENAMED = `
- EndToEnd
    - Subscription
        * <P1> Open Personal View blade
            - Open the subscription blade from the left nav
                - The blade renders in view mode

        * <P1> Close blade
            - Close the blade
                - The blade closes

## Journey Synthesis Table
| Subscription Flow | Open subscription blade → Close blade | N/A | N/A | jira.md | — |
`

// Draft where JST references "Open subscription blade" but the current scenarios
// are completely unrelated (no fuzzy match within threshold).
const DRAFT_NO_MATCH = `
- EndToEnd
    - Unrelated
        * <P1> Navigate to dashboard panel
            - Click the nav icon
                - Dashboard renders

        * <P1> Submit form and confirm
            - Fill the form fields
                - Confirmation message appears

## Journey Synthesis Table
| Subscription Flow | Open subscription blade → Submit form and confirm | N/A | N/A | jira.md | — |
`

// Draft where all JST chain segments exactly match current scenario titles.
const DRAFT_ALL_RESOLVE = `
- EndToEnd
    - Subscription
        * <P1> Open subscription blade
            - Open the blade from left nav
                - The blade renders

        * <P1> Close blade
            - Close the blade
                - The blade is dismissed

## Journey Synthesis Table
| Subscription Flow | Open subscription blade → Close blade | N/A | N/A | jira.md | — |
`

describe('findStaleChainTitles', () => {
  it('returns rowIndex, missing title, and best-match suggestion when scenario was renamed', () => {
    const results = findStaleChainTitles(DRAFT_RENAMED)
    const stale = results.find((r) => r.missingTitle === 'Open subscription blade')
    expect(stale).toBeDefined()
    expect(stale.suggestion).toBe('Open Personal View blade')
    expect(typeof stale.rowIndex).toBe('number')
    expect(stale.chainKind).toBe('happy_path_chain')
  })

  it('returns suggestion: null when no scenario is similar enough (Levenshtein above threshold)', () => {
    const results = findStaleChainTitles(DRAFT_NO_MATCH)
    const stale = results.find((r) => r.missingTitle === 'Open subscription blade')
    expect(stale).toBeDefined()
    expect(stale.suggestion).toBeNull()
  })

  it('returns [] when all chain titles still resolve to current scenarios', () => {
    const results = findStaleChainTitles(DRAFT_ALL_RESOLVE)
    expect(results).toHaveLength(0)
  })

  it('returns [] when draftContent has no JST section', () => {
    const content = `- EndToEnd\n    - Flow\n        * <P1> Some scenario\n`
    expect(findStaleChainTitles(content)).toHaveLength(0)
  })

  it('returns [] when draftContent has no scenario bullets (no false positives on empty drafts)', () => {
    const content = `## Journey Synthesis Table\n| Flow | Open blade → Close blade | N/A | N/A | jira.md | — |\n`
    expect(findStaleChainTitles(content)).toHaveLength(0)
  })

  it('reports the correct chainKind for interruption and recovery chains', () => {
    const draft = `
- EndToEnd
    - Flow
        * <P1> Happy step
            - Do it
                - Done

## Journey Synthesis Table
| Flow | Happy step | Missing interruption | Missing recovery | jira.md | — |
`
    const results = findStaleChainTitles(draft)
    expect(results.some((r) => r.chainKind === 'interruption_chain' && r.missingTitle === 'Missing interruption')).toBe(true)
    expect(results.some((r) => r.chainKind === 'recovery_chain' && r.missingTitle === 'Missing recovery')).toBe(true)
  })
})

describe('detectScenarioTableColumnMismatch', () => {
  it('returns false for empty section', () => {
    expect(detectScenarioTableColumnMismatch('', [])).toBe(false)
  })

  it('returns false when section has no pipe rows', () => {
    expect(detectScenarioTableColumnMismatch('some text\nno pipes here', [])).toBe(false)
  })

  it('returns false when pipe rows exist and rows parsed successfully', () => {
    const section = '| S1 | C1 | Dashboard load | Happy path | P1 |\n| S2 | C2 | Auth | Flow | P2 |'
    const rows = [['S1', 'C1', 'Dashboard load', 'Happy path', 'P1']]
    expect(detectScenarioTableColumnMismatch(section, rows)).toBe(false)
  })

  it('returns true when pipe rows exist but none parse as 5-column (column mismatch)', () => {
    const section = '| S1 | C1 | Dashboard load | Happy path |\n| S2 | C2 | Auth |'
    expect(detectScenarioTableColumnMismatch(section, [])).toBe(true)
  })

  it('ignores markdown separator rows when counting pipe rows', () => {
    // Only separator row — rawPipeRows should be 0
    const section = '|---|---|---|---|---|'
    expect(detectScenarioTableColumnMismatch(section, [])).toBe(false)
  })
})
