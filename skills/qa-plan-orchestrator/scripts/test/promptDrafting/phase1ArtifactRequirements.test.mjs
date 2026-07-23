import { describe, it, expect } from 'vitest'
import { buildPhase1ArtifactRequirements } from '../../lib/promptDrafting/phase1ArtifactRequirements.mjs'

// Batch-5 fix (Finding 2): moved out of the promptBuildersSplit.test.mjs aggregate so this
// leaf has its own mirrored test file (lib/promptDrafting/phase1ArtifactRequirements.mjs ->
// test/promptDrafting/phase1ArtifactRequirements.test.mjs). Assertion unchanged.
describe('phase1ArtifactRequirements.mjs (batch-5 leaf)', () => {
  it('dispatches per source family', () => {
    expect(buildPhase1ArtifactRequirements('jira', 'FEAT1', '/rd', false)).toContain('jira_issue_FEAT1.md')
    expect(buildPhase1ArtifactRequirements('unknown', 'FEAT1', '/rd', false)).toBe('Save required artifacts under context/ per the context-coverage-contract.')
  })
})

// Task 2 (change-impact evidence): the github branch used to be a one-line stub naming
// only the two output files. It must now require the richer traceability contract (exact
// columns, exact-key search behavior, and the tri-state legitimately_empty/
// pre_implementation/unavailable distinction) so the GitHub evidence agent has the same
// level of prescriptive detail as the jira/confluence/figma branches already have.
describe('phase1ArtifactRequirements.mjs — github change-impact contract (Task 2)', () => {
  const text = buildPhase1ArtifactRequirements('github', 'BCIN-1', '/run', false)

  it('requires both output artifacts', () => {
    expect(text).toContain('/run/context/github_diff_BCIN-1.md')
    expect(text).toContain('/run/context/github_traceability_BCIN-1.md')
  })

  it('requires the exact traceability column contract', () => {
    expect(text).toContain('changed_condition | shared_consumers | state_transition | boundary')
    expect(text).toContain('change_id | source | component | changed_condition | shared_consumers | state_transition | boundary | surfaces | regression_oracle')
  })

  it('instructs an exact-key search across PR titles, bodies, commits, and linked child-defect keys', () => {
    expect(text).toMatch(/pull request titles/)
    expect(text).toMatch(/pull request bodies/)
    expect(text).toMatch(/commit messages/)
    expect(text).toMatch(/linked child-defect keys/)
  })

  it('names the diff inspection targets: count thresholds, state restoration, feature flags, platform branches, shared package consumers', () => {
    expect(text).toMatch(/count thresholds/)
    expect(text).toMatch(/state restoration/)
    expect(text).toMatch(/feature flags/)
    expect(text).toMatch(/platform branches/)
    expect(text).toMatch(/shared package consumers/)
  })

  it('distinguishes legitimately_empty, pre_implementation, and unavailable', () => {
    expect(text).toContain('legitimately_empty')
    expect(text).toContain('pre_implementation')
    expect(text).toContain('unavailable')
  })

  // Fix round 1, Finding 2: evidence-state reconciliation (risk/evidenceStatusMarker.mjs)
  // parses this exact line out of the diff-summary artifact — it must be required
  // verbatim so the agent's classification is machine-readable, not just prose.
  it('requires a machine-readable Evidence-Status marker line in the diff summary artifact', () => {
    expect(text).toContain('Evidence-Status:')
    expect(text).toMatch(/Evidence-Status: <status>/)
  })
})
