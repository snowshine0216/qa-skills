import { describe, it, expect } from 'vitest'
import { countShardCandidateRows, estimateShardCandidateCount, SHARD_CANDIDATE_COUNT_WARNING_THRESHOLD } from '../../lib/promptDrafting/phase4aShardEstimate.mjs'

// Batch-5 fix (Finding 2): moved out of the phase4aShardsSplit.test.mjs aggregate so this
// leaf has its own mirrored test file (lib/promptDrafting/phase4aShardEstimate.mjs ->
// test/promptDrafting/phase4aShardEstimate.test.mjs). Assertion unchanged.
describe('phase4aShardEstimate.mjs (batch-5 leaf)', () => {
  it('counts candidate rows and estimates a volume', () => {
    expect(countShardCandidateRows('- one\n- two\n')).toBe(2)
    expect(estimateShardCandidateCount('- one\n', [])).toBeGreaterThanOrEqual(1)
    expect(SHARD_CANDIDATE_COUNT_WARNING_THRESHOLD).toBe(200)
  })
})
