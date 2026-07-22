import { describe, it, expect } from 'vitest'
import { formatDuplicateCandidatesBlock, formatOverflowSidecar, DUPLICATE_PAIR_INLINE_CAP } from '../../lib/phaseDescriptions/phase5a.mjs'

const pair = (i) => ({ a: `A${i}`, b: `B${i}`, ratio: 0.7 })

describe('formatDuplicateCandidatesBlock cap (criterion 16)', () => {
  it('is byte-identical below the cap (strict no-op)', () => {
    const pairs = Array.from({ length: 3 }, (_, i) => pair(i))
    const { block, overflowPairs } = formatDuplicateCandidatesBlock(pairs)
    expect(overflowPairs).toEqual([])
    expect(block).toContain('- "A0" ~ "B0" (overlap 0.70)')
    expect(block).not.toMatch(/more pairs in/)
  })
  it('at exactly the cap, no overflow', () => {
    const pairs = Array.from({ length: DUPLICATE_PAIR_INLINE_CAP }, (_, i) => pair(i))
    const { overflowPairs } = formatDuplicateCandidatesBlock(pairs, { overflowSidecarPath: '/r/context/dups.md' })
    expect(overflowPairs).toEqual([])
  })
  it('above the cap, inline is capped and overflow is referenced by path', () => {
    const pairs = Array.from({ length: DUPLICATE_PAIR_INLINE_CAP + 5 }, (_, i) => pair(i))
    const { block, overflowPairs } = formatDuplicateCandidatesBlock(pairs, { overflowSidecarPath: '/r/context/dups.md' })
    expect(overflowPairs.length).toBe(5)
    expect(block).toMatch(/and 5 more pairs in \/r\/context\/dups\.md/)
    // inline shows exactly the first cap pairs
    expect(block).toContain(`- "A${DUPLICATE_PAIR_INLINE_CAP - 1}" ~ "B${DUPLICATE_PAIR_INLINE_CAP - 1}"`)
    expect(block).not.toContain(`- "A${DUPLICATE_PAIR_INLINE_CAP}" ~ "B${DUPLICATE_PAIR_INLINE_CAP}"`)
  })
  it('formatOverflowSidecar renders the same line format', () => {
    expect(formatOverflowSidecar([pair(99)])).toContain('- "A99" ~ "B99" (overlap 0.70)')
  })
})
