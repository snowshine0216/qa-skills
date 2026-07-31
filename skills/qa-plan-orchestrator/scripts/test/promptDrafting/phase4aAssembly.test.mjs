import { describe, it, expect } from 'vitest'
import { assemblePhase4aCandidateDraft, validateShardResults } from '../../lib/promptDrafting/phase4aAssembly.mjs'

// Batch-5 fix (Finding 2): moved out of the phase4aShardsSplit.test.mjs aggregate so this
// leaf has its own mirrored test file (lib/promptDrafting/phase4aAssembly.mjs ->
// test/promptDrafting/phase4aAssembly.test.mjs). Both assertions unchanged; the
// validateShardResults case was originally grouped (mislabeled) under the aggregate's
// "phase4aShardPlanning.mjs (leaf)" describe block even though it imports from
// phase4aAssembly.mjs -- it is relocated here to mirror its real physical home.
describe('phase4aAssembly.mjs (batch-5 leaf)', () => {
  it('validateShardResults accepts a completed non-empty result', () => {
    const output = '- S\n    * <P1> title\n        - Applies to: Library/grid\n            - act\n                - result'
    const result = validateShardResults([{ status: 'completed', output, agentId: 'a' }], [{ slug: 's' }])
    expect(result.ok).toBe(true)
  })
  it('assembles a single fragment into a candidate draft', () => {
    const { markdown } = assemblePhase4aCandidateDraft(
      [{ slug: 's1', content: '- <P1> Only scenario\n    - step' }],
      { h1: '# Plan', metadataTable: '| k | v |' }
    )
    expect(markdown).toContain('Only scenario')
  })

  it('rejects only the structurally invalid completed shard before assembly', () => {
    const results = [
      {
        status: 'completed', agentId: 'clean', outputFile: '/tmp/clean.md',
        output: '- Clean\n    * <P1> title\n        - Applies to: Library/grid\n            - act\n                - result',
      },
      {
        status: 'completed', agentId: 'bad', outputFile: '/tmp/bad.md',
        output: '- Bad\n* <P1> title\n    - Applies to: Library/grid\n        - Action: act\n            - Expected: result',
      },
    ]
    const result = validateShardResults(results, [{ slug: 'clean' }, { slug: 'bad' }])
    expect(result.ok).toBe(false)
    expect(result.error).toContain('shard "bad"')
    expect(result.rejectedOutputFiles).toEqual(['/tmp/bad.md'])
  })
})
