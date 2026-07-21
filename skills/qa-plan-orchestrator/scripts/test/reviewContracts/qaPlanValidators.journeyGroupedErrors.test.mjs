import { describe, it, expect } from 'vitest'
import { validateJourneySynthesisTablePreservation } from '../../lib/reviewContracts/qaPlanValidators.mjs'
import { groupStaleChainTitlesByRow } from '../../lib/reviewContracts/journeySync.mjs'

// QPO-6: a single mis-written chain row used to produce one validator error per
// `→`-separated segment; the failing 50+ errors made it impossible to tell which
// rows were broken. The grouped output emits ONE failure per row, listing every
// unmatched segment with the best fuzzy-match suggestion.

const beforeDraft = `Plan

- EndToEnd
    - Flow
        * <P1> Open dashboard in design mode
            - step
                - done

        * <P1> Copy group to a different panel
            - step
                - done

        * <P1> Copy fails on network drop
            - step
                - done

## Journey Synthesis Table

| journey_name | happy_path_chain | interruption_chain | recovery_chain | evidence_source | na_justification |
| --- | --- | --- | --- | --- | --- |
| Author copies a free-form group | Open dashboard in design mode → Copy group to a different panel | Copy fails on network drop | — | jira.md | — |
`

describe('groupStaleChainTitlesByRow (QPO-6) — grouping helper', () => {
  it('returns empty list when no chain segments are stale', () => {
    const out = groupStaleChainTitlesByRow(beforeDraft)
    expect(out).toEqual([])
  })

  it('groups multiple stale segments from the same row into a single entry with the row journey_name', () => {
    const after = beforeDraft.replace('Open dashboard in design mode', 'Open dashboard (renamed)')
      .replace('Copy group to a different panel', 'Copy group to another panel')
      .replace('Copy fails on network drop', 'Copy fails when network drops')
    const out = groupStaleChainTitlesByRow(after)
    // Three scenarios renamed; the JST still references the original titles.
    expect(out).toHaveLength(1)
    expect(out[0].journey_name).toBe('Author copies a free-form group')
    expect(out[0].rowIndex).toBe(0)
    expect(out[0].staleSegments.length).toBeGreaterThanOrEqual(3)
    // Suggestions should resolve to the renamed titles for the close fuzzy matches.
    const hasSuggestion = out[0].staleSegments.some(
      (s) => s.suggestion && s.suggestion.includes('renamed'),
    )
    expect(hasSuggestion).toBe(true)
  })

  it('emits one group per stale row when two distinct rows are broken', () => {
    const twoRowDraft = `Plan

- EndToEnd
    - Flow
        * <P1> Sign in works
            - step
                - done

        * <P1> Sign out works
            - step
                - done

## Journey Synthesis Table

| journey_name | happy_path_chain | interruption_chain | recovery_chain | evidence_source | na_justification |
| --- | --- | --- | --- | --- | --- |
| Authentication flow | Sign in works → Sign out works | — | — | jira.md | — |
| Subscription flow | Open subscription → Close subscription | — | — | jira.md | — |
`
    const out = groupStaleChainTitlesByRow(twoRowDraft)
    // Only the second row references missing titles ("Open subscription", "Close subscription").
    expect(out).toHaveLength(1)
    expect(out[0].journey_name).toBe('Subscription flow')
    expect(out[0].rowIndex).toBe(1)
    expect(out[0].staleSegments).toHaveLength(2)
  })
})

describe('validateJourneySynthesisTablePreservation (QPO-6) — grouped failure format', () => {
  it('emits exactly one failure per broken row regardless of how many segments are stale', () => {
    const afterDraft = beforeDraft
      .replace('Open dashboard in design mode', 'Open dashboard (renamed)')
      .replace('Copy group to a different panel', 'Copy group to another panel')

    const result = validateJourneySynthesisTablePreservation(beforeDraft, afterDraft)
    expect(result.ok).toBe(false)
    // Two segments renamed in one row → one grouped failure, not two.
    const journeyRowFailures = result.failures.filter((f) =>
      f.startsWith('Journey Synthesis Table row'),
    )
    expect(journeyRowFailures).toHaveLength(1)
    expect(journeyRowFailures[0]).toContain('Author copies a free-form group')
    expect(journeyRowFailures[0]).toContain('happy_path_chain')
    // Both unmatched segments must be itemized inside the single grouped failure.
    expect(journeyRowFailures[0]).toContain('Open dashboard in design mode')
    expect(journeyRowFailures[0]).toContain('Copy group to a different panel')
  })

  it('emits a "no close match found" hint when no fuzzy candidate is within threshold', () => {
    const afterDraft = beforeDraft
      .replace('* <P1> Open dashboard in design mode', '* <P1> Completely unrelated scenario')
      .replace('* <P1> Copy group to a different panel', '* <P1> Another unrelated thing')
      .replace('* <P1> Copy fails on network drop', '* <P1> Yet another mismatch')

    const result = validateJourneySynthesisTablePreservation(beforeDraft, afterDraft)
    expect(result.ok).toBe(false)
    const grouped = result.failures.find((f) => f.startsWith('Journey Synthesis Table row'))
    expect(grouped).toBeDefined()
    expect(grouped).toContain('no close match found')
  })
})
