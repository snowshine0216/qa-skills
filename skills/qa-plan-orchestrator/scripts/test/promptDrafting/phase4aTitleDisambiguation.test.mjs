import { describe, it, expect } from 'vitest'
import { disambiguateCrossShardTitles } from '../../lib/promptDrafting/phase4aTitleDisambiguation.mjs'

// Batch-5 fix (Finding 2): moved out of the phase4aShardsSplit.test.mjs aggregate so this
// leaf has its own mirrored test file (lib/promptDrafting/phase4aTitleDisambiguation.mjs ->
// test/promptDrafting/phase4aTitleDisambiguation.test.mjs). Assertion unchanged.
describe('phase4aTitleDisambiguation.mjs (batch-5 leaf)', () => {
  it('renames a title colliding across two fragments', () => {
    const frags = [
      { slug: 'a', body: '- <P1> Dup title\n    - step' },
      { slug: 'b', body: '- <P1> Dup title\n    - step' },
    ]
    const { renames } = disambiguateCrossShardTitles(frags)
    expect(renames.length).toBe(1)
  })
})
