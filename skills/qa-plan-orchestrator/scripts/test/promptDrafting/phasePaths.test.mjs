import { describe, it, expect } from 'vitest'
import { resolvePhasePaths, resolvePhaseSpawnOutputFiles } from '../../lib/promptDrafting/phasePaths.mjs'

// Batch-5 fix (Finding 2): moved out of the promptBuildersSplit.test.mjs aggregate so this
// leaf has its own mirrored test file (lib/promptDrafting/phasePaths.mjs ->
// test/promptDrafting/phasePaths.test.mjs). Assertion unchanged.
describe('phasePaths.mjs (batch-5 leaf)', () => {
  it('resolves phase paths and spawn output files', () => {
    const paths = resolvePhasePaths('phase4b', 'FEAT1', '/rd', {})
    expect(paths.inputDraftPath).toContain('qa_plan_phase4a_r1.md')
    expect(resolvePhaseSpawnOutputFiles('phase3', 'FEAT1', '/rd', {})).toEqual(['/rd/phase3_output.md'])
  })
})
