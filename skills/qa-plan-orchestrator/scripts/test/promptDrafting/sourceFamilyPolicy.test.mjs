import { describe, it, expect } from 'vitest'
import { getSourceFamilyArtifactPaths, getApprovedSkillForFamily, getDisallowedToolsForFamily } from '../../lib/promptDrafting/sourceFamilyPolicy.mjs'

// Batch-5 fix (Finding 2): moved out of the promptBuildersSplit.test.mjs aggregate so this
// leaf has its own mirrored test file (lib/promptDrafting/sourceFamilyPolicy.mjs ->
// test/promptDrafting/sourceFamilyPolicy.test.mjs). Assertion unchanged.
describe('sourceFamilyPolicy.mjs (batch-5 leaf)', () => {
  it('returns per-family artifact paths and policy', () => {
    expect(getSourceFamilyArtifactPaths('jira', 'FEAT1')).toContain('context/jira_issue_FEAT1.md')
    expect(getApprovedSkillForFamily('jira')).toBe('jira-cli')
    expect(getDisallowedToolsForFamily('jira')).toContain('browser')
  })
})
