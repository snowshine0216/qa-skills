import { describe, it, expect } from 'vitest'
import {
  resolvePhasePaths,
  resolvePhaseSpawnOutputFiles,
  reviewRoundPaths,
} from '../../lib/promptDrafting/phasePaths.mjs'
import { resolvePhase5aSeedPaths } from '../../lib/reviewLoop/reviewRoundPaths.mjs'

// Batch-5 fix (Finding 2): moved out of the promptBuildersSplit.test.mjs aggregate so this
// leaf has its own mirrored test file (lib/promptDrafting/phasePaths.mjs ->
// test/promptDrafting/phasePaths.test.mjs).
// Stage-2 fix: generic reviewRoundPaths keeps the six archival keys only; seed paths
// stay on resolvePhase5aSeedPaths so Object.values archival cannot relocate seeds.
describe('phasePaths.mjs (batch-5 leaf)', () => {
  it('resolves phase paths and spawn output files', () => {
    const paths = resolvePhasePaths('phase4b', 'FEAT1', '/rd', {})
    expect(paths.inputDraftPath).toContain('qa_plan_phase4a_r1.md')
    expect(resolvePhaseSpawnOutputFiles('phase3', 'FEAT1', '/rd', {})).toEqual(['/rd/phase3_output.md'])
  })

  it.each([
    {
      phaseId: 'phase5a',
      round: 1,
      expected: {
        reviewOutput: '/rd/phase5a_review_output_r1.md',
        refactorOutput: '/rd/phase5a_refactor_output_r1.md',
        reviewNotes: '/rd/context/review_notes_FEAT1_phase5a_r1.md',
        reviewDelta: '/rd/context/review_delta_FEAT1_phase5a_r1.md',
        draft: '/rd/drafts/qa_plan_phase5a_r1.md',
        preservationAudit: '/rd/coverage_preservation_audit_phase5a_r1.json',
      },
    },
    {
      phaseId: 'phase5b',
      round: 4,
      expected: {
        reviewOutput: '/rd/phase5b_review_output_r4.md',
        refactorOutput: '/rd/phase5b_refactor_output_r4.md',
        reviewNotes: '/rd/context/checkpoint_audit_FEAT1_phase5b_r4.md',
        reviewDelta: '/rd/context/checkpoint_delta_FEAT1_phase5b_r4.md',
        draft: '/rd/drafts/qa_plan_phase5b_r4.md',
        preservationAudit: '/rd/coverage_preservation_audit_phase5b_r4.json',
      },
    },
  ])('resolves immutable $phaseId round $round paths', ({ phaseId, round, expected }) => {
    const paths = reviewRoundPaths({ phaseId, featureId: 'FEAT1', runDir: '/rd', round })
    expect(paths).toEqual(expected)
    expect(paths).not.toHaveProperty('seedMarkdown')
    expect(paths).not.toHaveProperty('seedManifest')
  })

  it('resolves Phase 5a seed paths via dedicated API (not reviewRoundPaths)', () => {
    expect(resolvePhase5aSeedPaths({ runDir: '/rd', round: 1 })).toEqual({
      markdown: '/rd/seeds/phase5a_review_r1.md',
      manifest: '/rd/seeds/phase5a_review_r1.json',
      state: '/rd/seeds/phase5a_review_r1.state.json',
    })
  })
})
