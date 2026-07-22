import { describe, it, expect } from 'vitest'
import { validateDraftCoveragePreservation, validateJourneySynthesisTablePreservation } from '../../lib/reviewContracts/qaPlanValidators.mjs'

// NOTE: the two scenario bodies deliberately differ ("do it" vs "flip the
// order and verify"). With identical bodies, the pre-existing fuzzy
// clarified-rename match (areEquivalentScenarioEntries: >80% block-token
// overlap short-circuits the ascending/descending contradiction check)
// treats "Sort descending" as a renamed "Sort ascending" and the removal
// never reaches the audit-sidecar code path at all — verified against the
// actual validator before writing this fixture.
const before = [
  '- Core Functional Flows',
  '    - Sort',
  '        - Sort ascending on metric <P1>',
  '            - do it',
  '        - Sort descending on metric <P1>',
  '            - flip the order and verify',
].join('\n')
const after = [
  '- Core Functional Flows',
  '    - Sort',
  '        - Sort ascending on metric <P1>',
  '            - do it',
].join('\n')

describe('merge-aware preservation', () => {
  it('fails a silent removal with no audit sidecar', () => {
    const r = validateDraftCoveragePreservation(before, after)
    expect(r.ok).toBe(false)
    expect(r.failures[0]).toMatch(/silent coverage regression/)
  })
  it('passes when the audit sidecar names the removal merged-into a survivor', () => {
    const auditSidecar = { round: 2, removed: [
      { removed_title: 'Sort descending on metric', disposition: 'merged-into', target_title: 'Sort ascending on metric', reason: 'union of steps + matrix rows' },
    ] }
    const r = validateDraftCoveragePreservation(before, after, { auditSidecar })
    expect(r.ok).toBe(true)
  })
  it('passes when the audit sidecar names the removal superseded-by a differently-scoped scenario', () => {
    const auditSidecar = { round: 2, removed: [
      { removed_title: 'Sort descending on metric', disposition: 'superseded-by', target_title: 'Sort ascending on metric', reason: 'behavior now covered under ascending scope' },
    ] }
    const r = validateDraftCoveragePreservation(before, after, { auditSidecar })
    expect(r.ok).toBe(true)
  })
  it('still fails when the audit sidecar names a different title (does not blanket-pass the round)', () => {
    const auditSidecar = { round: 2, removed: [
      { removed_title: 'Some unrelated scenario', disposition: 'merged-into', target_title: 'Sort ascending on metric', reason: 'unrelated' },
    ] }
    const r = validateDraftCoveragePreservation(before, after, { auditSidecar })
    expect(r.ok).toBe(false)
    expect(r.failures[0]).toMatch(/silent coverage regression/)
  })
  it('does not throw and still fails as a silent regression when the sidecar is malformed (null row)', () => {
    const auditSidecar = { round: 2, removed: [null] }
    expect(() => validateDraftCoveragePreservation(before, after, { auditSidecar })).not.toThrow()
    const r = validateDraftCoveragePreservation(before, after, { auditSidecar })
    expect(r.ok).toBe(false)
    expect(r.failures[0]).toMatch(/silent coverage regression/)
  })
})

describe('merge-aware journey synthesis table monotonicity', () => {
  const table2rows = '## Journey Synthesis Table\n| j1 | Open → View | N/A | N/A | jira.md | — |\n| j2 | Create → Save | Retry | Recover | jira.md | — |\n'
  const table1row = '## Journey Synthesis Table\n| j1 | Open → View | N/A | N/A | jira.md | — |\n'

  it('row count decrease still fails when no audit sidecar names the merge', () => {
    const beforeContent = `Plan\n\n${table2rows}`
    const afterContent = `Plan\n\n${table1row}`
    const r = validateJourneySynthesisTablePreservation(beforeContent, afterContent)
    expect(r.ok).toBe(false)
    expect(r.failures.some((f) => f.toLowerCase().includes('row'))).toBe(true)
  })

  it('row count decrease passes when the audit sidecar names the merge', () => {
    const beforeContent = `Plan\n\n${table2rows}`
    const afterContent = `Plan\n\n${table1row}`
    const auditSidecar = { round: 2, removed: [
      { removed_title: 'j2', disposition: 'merged-into', target_title: 'j1', reason: 'journeys unified' },
    ] }
    const r = validateJourneySynthesisTablePreservation(beforeContent, afterContent, { auditSidecar })
    expect(r.ok).toBe(true)
  })

  it('does not throw when the sidecar is malformed (null row filters out to empty, still blocks the shrink)', () => {
    const beforeContent = `Plan\n\n${table2rows}`
    const afterContent = `Plan\n\n${table1row}`
    const auditSidecar = { round: 2, removed: [null] }
    expect(() => validateJourneySynthesisTablePreservation(beforeContent, afterContent, { auditSidecar })).not.toThrow()
    const r = validateJourneySynthesisTablePreservation(beforeContent, afterContent, { auditSidecar })
    expect(r.ok).toBe(false)
  })
})
