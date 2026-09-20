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

describe('phase1ArtifactRequirements.mjs — spine source candidates', () => {
  it('requires every evidence family to emit a source-accounting candidate', () => {
    const github = buildPhase1ArtifactRequirements('github', 'BCIN-1', '/run', false)
    const confluence = buildPhase1ArtifactRequirements('confluence', 'BCIN-1', '/run', false)
    expect(github).toContain('/run/context/spine_source_candidates_github.json')
    expect(github).toMatch(/raw diff (?:index|parts)/i)
    expect(confluence).toContain('/run/context/spine_source_candidates_confluence.json')
    expect(confluence).toMatch(/linked implementation-design pages/i)
  })
})

describe('phase1ArtifactRequirements.mjs — provided local Figma frames', () => {
  const text = buildPhase1ArtifactRequirements('figma', 'BCIN-8194', '/run', false, false, {
    providedFigmaFramesManifest: 'context/figma_frames_manifest_BCIN-8194.json',
  })

  it('reads only the current run manifest and copied frames without live capture', () => {
    expect(text).toContain('/run/context/figma_frames_manifest_BCIN-8194.json')
    expect(text).toContain('/run/context/figma_frames/')
    expect(text).toMatch(/Do NOT open|do not open/i)
    expect(text).not.toMatch(/capture the frames/i)
  })

  it('requires every UX claim to cite a literal PNG basename from the manifest', () => {
    expect(text).toMatch(/every UX claim/i)
    expect(text).toMatch(/PNG filename/i)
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
    expect(text).toContain('change_id | source | state | component | changed_condition | shared_consumers | state_transition | boundary | surfaces | regression_oracle')
  })

  // Found by checking the BCIN-8194 rows against live GitHub: the spine folded
  // a cross-surface localization class on the strength of PR-16260, which had
  // never merged, and whose already-merged duplicate PR-16262 carried the same
  // string. Merge state was not asked for, so it was not reported.
  it('makes the merge state a read fact, and excludes closed-unmerged changes', () => {
    expect(text).toMatch(/exactly one of `merged` or `open`/)
    expect(text).toMatch(/READ FROM GITHUB/)
    expect(text).toMatch(/CLOSED-UNMERGED pull request gets NO ROW/)
    expect(text).toMatch(/gh api repos\/<owner>\/<repo>\/pulls\/<number> --jq \.merged/)
  })

  it('bars an unmerged change from being cited as evidence', () => {
    expect(text).toMatch(/`open` row is reportable but is NOT evidence/)
    expect(text).toMatch(/PR-16260/)
    expect(text).toMatch(/SEARCH THE REPO FOR A DUPLICATE/)
  })

  // The split rule used to end "repeat the other cells if they are identical",
  // which is precisely how one description written for a PAIR got copied onto
  // both halves of `PR-16224 + PR-16279`.
  it('requires a per-change description rather than copied cells', () => {
    expect(text).toMatch(/ITS OWN DESCRIPTION, re-derived from that change's own diff/)
    expect(text).toMatch(/Do NOT copy the other cells across/)
    expect(text).not.toMatch(/repeat the other cells if they are identical/)
  })

  // Stage 3 widened this deliberately. The clause used to say "the feature key
  // plus any linked child-DEFECT keys", and BCIN-8194's implementation was
  // keyed to child STORIES — so the pilot's correct result was the agent's own
  // initiative, not the instruction's. Asserting the narrow wording would now
  // pin the defect in place.
  it('instructs an exact-key search across PR titles, bodies, commits — over the WHOLE key set', () => {
    expect(text).toMatch(/pull request titles/)
    expect(text).toMatch(/pull request bodies/)
    expect(text).toMatch(/commit messages/)
    expect(text).toMatch(/every child issue \(stories as well as defects/)
    expect(text).toMatch(/every linked customer and internal defect/)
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

// BCIN-8194 backtest fix 1. The run's traceability artifact held one cell reading
// `PR-16224 + PR-16279`. The old rule ("`change_id` is the PR number/commit SHA
// exactly as it appears in GitHub") did not say a cell holds only ONE, so the
// agent combined two changes into one row and both ids went unresolvable against
// the frozen evidence inventory. postValidatePhase1 now rejects such a cell; the
// prompt must tell the agent not to write one in the first place.
describe('phase1ArtifactRequirements.mjs — one change_id per traceability row (BCIN-8194)', () => {
  const text = buildPhase1ArtifactRequirements('github', 'BCIN-8194', '/run', false)

  it('states that a change_id cell carries exactly one id', () => {
    expect(text).toMatch(/`change_id` (?:cell )?(?:holds|carries|is) exactly ONE/i)
  })

  it('names the combined-cell shape as forbidden and says to split the row', () => {
    expect(text).toContain('PR-16224 + PR-16279')
    expect(text).toMatch(/NEVER combine/)
    expect(text).toMatch(/its own row/i)
  })

  it('says why: a combined cell resolves to neither id downstream', () => {
    expect(text).toMatch(/unresolvable/i)
  })
})
