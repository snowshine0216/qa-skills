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
