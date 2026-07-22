import { describe, it, expect } from 'vitest'
import { splitFragment, mergeNamedBlocks, mergePreRequisiteBlocks } from '../../lib/promptDrafting/phase4aFragmentMerge.mjs'

// Batch-5 fix (Finding 2): moved out of the phase4aShardsSplit.test.mjs aggregate so this
// leaf has its own mirrored test file (lib/promptDrafting/phase4aFragmentMerge.mjs ->
// test/promptDrafting/phase4aFragmentMerge.test.mjs). Assertion unchanged.
describe('phase4aFragmentMerge.mjs (batch-5 leaf)', () => {
  it('splits a fragment into body/preReq/commonSetup and merges named blocks', () => {
    const split = splitFragment('- top bullet\n')
    expect(split.body).toContain('top bullet')
    const merged = mergeNamedBlocks([{ name: 'CS-1', lines: ['### CS-1', '- step'] }], 'Common Setup')
    expect(merged).toContain('CS-1')
    const { markdown } = mergePreRequisiteBlocks([])
    expect(markdown).toBe('')
  })
})
