import { describe, it, expect } from 'vitest'
import { getPhaseReferenceInstructions } from '../../lib/promptDrafting/phaseReferenceInstructions.mjs'

// Batch-5 fix (Finding 2): moved out of the promptBuildersSplit.test.mjs aggregate so this
// leaf has its own mirrored test file (lib/promptDrafting/phaseReferenceInstructions.mjs ->
// test/promptDrafting/phaseReferenceInstructions.test.mjs). Assertion unchanged.
describe('phaseReferenceInstructions.mjs (batch-5 leaf)', () => {
  it('returns the phase3 reference block', () => {
    expect(getPhaseReferenceInstructions('phase3', '/skill/root')).toContain('phase3-contract.md')
  })
})
