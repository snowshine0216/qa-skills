import { describe, it, expect } from 'vitest'
import {
  validateCoverageCompletenessLensAudit,
  COVERAGE_COMPLETENESS_LENSES,
} from '../../lib/reviewContracts/qaPlanValidators.mjs'

const validSection = `## Coverage Completeness Lens Audit

| lens_id | lens_name | applicable | evidence | gap_summary | status |
| --- | --- | --- | --- | --- | --- |
| SET_MEMBERSHIP | Set-membership completeness | yes | confluence.md §3.1 enumerates targets | none | pass |
| NEGATIVE_VISIBILITY | Negative visibility matrix | yes | confluence.md §3.2 lists modes | none | pass |
| INTERNAL_MODEL_PARITY | Internal-model parity | yes | confluence.md §3.3 names VirtualGroup | none | pass |
| COMPOSITION_MATRIX | Composition matrix | yes | confluence.md §3.4 enumerates member types | none | pass |
| PATH_PARITY | Path parity | yes | jira.md AC8 lists undo paths | none | pass |
| UNIT_VS_CONTAINER | Unit-vs-container distinction | yes | confluence.md §3.5 names both menus | none | pass |
| CROSS_BOUNDARY_REF_CLEARING | Cross-boundary reference clearing | yes | confluence.md §3.6 names layouts | none | pass |
| NEGATIVE_OF_POSITIVE | Negative variant of every positive rule | yes | confluence.md §3.7 enumerates positive rules | none | pass |
| CROSS_REF_FAMILY_ENUMERATION | Enumerate every cross-reference family on the surface | yes | confluence.md §3.8 names one family; surface admits parallel families | none | pass |
`

describe('validateCoverageCompletenessLensAudit', () => {
  it('exports the canonical lens list with 9 entries', () => {
    expect(COVERAGE_COMPLETENESS_LENSES).toHaveLength(9)
    const ids = COVERAGE_COMPLETENESS_LENSES.map((l) => l.id)
    expect(ids).toEqual([
      'SET_MEMBERSHIP',
      'NEGATIVE_VISIBILITY',
      'INTERNAL_MODEL_PARITY',
      'COMPOSITION_MATRIX',
      'PATH_PARITY',
      'UNIT_VS_CONTAINER',
      'CROSS_BOUNDARY_REF_CLEARING',
      'NEGATIVE_OF_POSITIVE',
      'CROSS_REF_FAMILY_ENUMERATION',
    ])
  })

  it('accepts a valid table with all 9 lenses passing', () => {
    const result = validateCoverageCompletenessLensAudit(validSection)
    expect(result.failures).toEqual([])
    expect(result.ok).toBe(true)
  })

  it('rejects a missing section', () => {
    const result = validateCoverageCompletenessLensAudit('# QA Plan\n\nNo lens audit here.\n')
    expect(result.ok).toBe(false)
    expect(result.failures.some((f) => f.includes('SET_MEMBERSHIP'))).toBe(true)
    expect(result.failures.some((f) => f.includes('CROSS_BOUNDARY_REF_CLEARING'))).toBe(true)
  })

  it('rejects a section missing one required lens row', () => {
    const partial = validSection.replace(/\| PATH_PARITY .*\n/, '')
    const result = validateCoverageCompletenessLensAudit(partial)
    expect(result.ok).toBe(false)
    expect(result.failures.some((f) => f.includes('PATH_PARITY'))).toBe(true)
  })

  it('rejects a row with status=fail and empty gap_summary', () => {
    const failing = validSection.replace(
      /\| PATH_PARITY \| Path parity \| yes \| jira.md AC8 lists undo paths \| none \| pass \|/,
      '| PATH_PARITY | Path parity | yes | jira.md AC8 lists undo paths | none | fail |',
    )
    const result = validateCoverageCompletenessLensAudit(failing)
    expect(result.ok).toBe(false)
    expect(
      result.failures.some((f) => f.includes('PATH_PARITY') && f.includes('gap_summary')),
    ).toBe(true)
  })

  it('accepts a row with status=fail and a non-empty gap_summary AND a paired BF-LENS row', () => {
    const failing = `${validSection.replace(
      /\| PATH_PARITY \| Path parity \| yes \| jira.md AC8 lists undo paths \| none \| pass \|/,
      '| PATH_PARITY | Path parity | yes | jira.md AC8 lists undo paths | Missing undo coverage on selector duplicate path | fail |',
    )}
## Blocking Findings

| finding_id | section | issue | why_blocking | required_action |
| --- | --- | --- | --- | --- |
| BF-LENS-PATH_PARITY | Core Functional Flows | undo coverage gap | lens audit failed | Add undo scenario for the duplicate path |
`
    const result = validateCoverageCompletenessLensAudit(failing)
    expect(result.ok).toBe(true)
  })

  it('rejects a row with invalid lens_id', () => {
    const bad = validSection.replace(
      '| SET_MEMBERSHIP |',
      '| MADE_UP_LENS |',
    )
    const result = validateCoverageCompletenessLensAudit(bad)
    expect(result.ok).toBe(false)
    expect(
      result.failures.some((f) => f.includes('unknown lens_id') && f.includes('MADE_UP_LENS')),
    ).toBe(true)
    expect(result.failures.some((f) => f.includes('SET_MEMBERSHIP'))).toBe(true)
  })

  it('rejects a row with invalid status', () => {
    const bad = validSection.replace(
      /\| PATH_PARITY \| Path parity \| yes \| jira.md AC8 lists undo paths \| none \| pass \|/,
      '| PATH_PARITY | Path parity | yes | jira.md AC8 lists undo paths | none | maybe |',
    )
    const result = validateCoverageCompletenessLensAudit(bad)
    expect(result.ok).toBe(false)
    expect(
      result.failures.some((f) => f.includes('PATH_PARITY') && f.includes('invalid status')),
    ).toBe(true)
  })

  it('rejects applicable=no with empty evidence cell', () => {
    const bad = validSection.replace(
      /\| UNIT_VS_CONTAINER \| Unit-vs-container distinction \| yes \| confluence.md §3.5 names both menus \| none \| pass \|/,
      '| UNIT_VS_CONTAINER | Unit-vs-container distinction | no | none | none | n/a |',
    )
    const result = validateCoverageCompletenessLensAudit(bad)
    expect(result.ok).toBe(false)
    expect(
      result.failures.some(
        (f) =>
          f.includes('UNIT_VS_CONTAINER') &&
          f.includes('applicable=no') &&
          f.includes('evidence'),
      ),
    ).toBe(true)
  })

  it('accepts applicable=no when evidence cell explains why', () => {
    const ok = validSection.replace(
      /\| UNIT_VS_CONTAINER \| Unit-vs-container distinction \| yes \| confluence.md §3.5 names both menus \| none \| pass \|/,
      '| UNIT_VS_CONTAINER | Unit-vs-container distinction | no | feature exposes only one operation surface — no parallel unit/container menu | none | n/a |',
    )
    const result = validateCoverageCompletenessLensAudit(ok)
    expect(result.ok).toBe(true)
  })

  it('rejects applicable=no with status != n/a', () => {
    const bad = validSection.replace(
      /\| UNIT_VS_CONTAINER \| Unit-vs-container distinction \| yes \| confluence.md §3.5 names both menus \| none \| pass \|/,
      '| UNIT_VS_CONTAINER | Unit-vs-container distinction | no | feature has no parallel menus | none | pass |',
    )
    const result = validateCoverageCompletenessLensAudit(bad)
    expect(result.ok).toBe(false)
    expect(
      result.failures.some(
        (f) =>
          f.includes('UNIT_VS_CONTAINER') &&
          f.includes('applicable=no') &&
          f.includes('n/a'),
      ),
    ).toBe(true)
  })

  it('rejects status=fail without a matching BF-LENS-<lens_id> Blocking Finding', () => {
    const failingNoBf = validSection.replace(
      /\| PATH_PARITY \| Path parity \| yes \| jira.md AC8 lists undo paths \| none \| pass \|/,
      '| PATH_PARITY | Path parity | yes | jira.md AC8 lists undo paths | Missing undo on duplicate path | fail |',
    )
    const result = validateCoverageCompletenessLensAudit(failingNoBf)
    expect(result.ok).toBe(false)
    expect(
      result.failures.some(
        (f) => f.includes('PATH_PARITY') && f.includes('BF-LENS-PATH_PARITY'),
      ),
    ).toBe(true)
  })

  it('accepts status=fail when a matching BF-LENS-<lens_id> Blocking Finding row is present', () => {
    const failingWithBf = `${validSection.replace(
      /\| PATH_PARITY \| Path parity \| yes \| jira.md AC8 lists undo paths \| none \| pass \|/,
      '| PATH_PARITY | Path parity | yes | jira.md AC8 lists undo paths | Missing undo on duplicate path | fail |',
    )}
## Blocking Findings

| finding_id | section | issue | why_blocking | required_action |
| --- | --- | --- | --- | --- |
| BF-LENS-PATH_PARITY | Core Functional Flows | undo coverage gap | lens audit failed | Add undo scenario for the duplicate path |
`
    const result = validateCoverageCompletenessLensAudit(failingWithBf)
    expect(result.ok).toBe(true)
  })

  // Task 2.5b: spec §3 "the 9 lenses may emit at most advisory (non-blocking)
  // findings once the [priority] budget is reached" — the pairing-with-
  // Blocking-Findings requirement is the enforcement that gets demoted.
  // Both branches pinned: below budget stays blocking (unchanged); at/over
  // budget the identical row becomes an advisory (non-blocking) warning.
  describe('budget-aware demotion (options.overBudget)', () => {
    const failingNoBf = validSection.replace(
      /\| PATH_PARITY \| Path parity \| yes \| jira.md AC8 lists undo paths \| none \| pass \|/,
      '| PATH_PARITY | Path parity | yes | jira.md AC8 lists undo paths | Missing undo on duplicate path | fail |',
    )

    it('below budget (overBudget: false): status=fail without a paired BF-LENS row is still blocking', () => {
      const result = validateCoverageCompletenessLensAudit(failingNoBf, { overBudget: false })
      expect(result.ok).toBe(false)
      expect(
        result.failures.some((f) => f.includes('PATH_PARITY') && f.includes('BF-LENS-PATH_PARITY')),
      ).toBe(true)
      expect(result.warnings).toEqual([])
    })

    it('no options argument at all: identical to overBudget: false (back-compat, pinned)', () => {
      const withOptions = validateCoverageCompletenessLensAudit(failingNoBf, { overBudget: false })
      const withoutOptions = validateCoverageCompletenessLensAudit(failingNoBf)
      expect(withoutOptions).toEqual(withOptions)
    })

    it('at/over budget (overBudget: true): status=fail without a paired BF-LENS row is ADVISORY, not blocking', () => {
      const result = validateCoverageCompletenessLensAudit(failingNoBf, { overBudget: true })
      expect(result.ok).toBe(true)
      expect(
        result.failures.some((f) => f.includes('PATH_PARITY') && f.includes('BF-LENS-PATH_PARITY')),
      ).toBe(false)
      expect(
        result.warnings.some((w) => w.includes('PATH_PARITY') && w.includes('BF-LENS-PATH_PARITY')),
      ).toBe(true)
    })

    it('at/over budget: unrelated schema failures (e.g. missing gap_summary) stay blocking', () => {
      const failingEmptyGapSummary = validSection.replace(
        /\| PATH_PARITY \| Path parity \| yes \| jira.md AC8 lists undo paths \| none \| pass \|/,
        '| PATH_PARITY | Path parity | yes | jira.md AC8 lists undo paths | none | fail |',
      )
      const result = validateCoverageCompletenessLensAudit(failingEmptyGapSummary, { overBudget: true })
      expect(result.ok).toBe(false)
      expect(
        result.failures.some((f) => f.includes('PATH_PARITY') && f.includes('gap_summary')),
      ).toBe(true)
    })

    it('at/over budget: a properly paired BF-LENS row still passes cleanly (no spurious warning)', () => {
      const failingWithBf = `${failingNoBf}
## Blocking Findings

| finding_id | section | issue | why_blocking | required_action |
| --- | --- | --- | --- | --- |
| BF-LENS-PATH_PARITY | Core Functional Flows | undo coverage gap | lens audit failed | Add undo scenario for the duplicate path |
`
      const result = validateCoverageCompletenessLensAudit(failingWithBf, { overBudget: true })
      expect(result.ok).toBe(true)
      expect(result.warnings).toEqual([])
    })
  })

  it('rejects applicable=yes with empty evidence', () => {
    const bad = validSection.replace(
      /\| COMPOSITION_MATRIX \| Composition matrix \| yes \| confluence.md §3.4 enumerates member types \| none \| pass \|/,
      '| COMPOSITION_MATRIX | Composition matrix | yes | none | none | pass |',
    )
    const result = validateCoverageCompletenessLensAudit(bad)
    expect(result.ok).toBe(false)
    expect(
      result.failures.some(
        (f) =>
          f.includes('COMPOSITION_MATRIX') &&
          f.includes('applicable=yes') &&
          f.includes('evidence'),
      ),
    ).toBe(true)
  })
})
