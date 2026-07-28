// Pure seam of commitCanonicalResult.mjs — reducing an attempts/ directory listing to
// candidate generation numbers. Inside commitUnitLocked this was a `.map(Number).filter(...)`
// chain fused with an existsSync probe, so the "which names even look like a generation"
// question could not be asked without a run directory on disk.
import { describe, it, expect } from 'vitest'
import { parseAttemptGenerations } from '../../lib/unit-commit/commitCanonicalResult.mjs'

describe('parseAttemptGenerations', () => {
  it('keeps positive integer directory names, in listing order', () => {
    expect(parseAttemptGenerations(['1', '2', '10'])).toEqual([1, 2, 10])
  })

  it('drops the sibling scratch/ directory', () => {
    // buildExecutionRequests mkdirs attempts/<gen>/scratch/ for every dispatch, so `scratch`
    // is the one non-numeric name guaranteed to appear next to real generations.
    expect(parseAttemptGenerations(['1', 'scratch'])).toEqual([1])
  })

  it('drops a stray .DS_Store', () => {
    // macOS drops one into every folder Finder visits — the same class of bug
    // unitContainer.mjs's listUnitDirNames documents.
    expect(parseAttemptGenerations(['.DS_Store', '1'])).toEqual([1])
  })

  it('drops 0 and negative names — a generation is 1-based', () => {
    expect(parseAttemptGenerations(['0', '-1', '1'])).toEqual([1])
  })

  it('drops non-integer numerics', () => {
    expect(parseAttemptGenerations(['1.5', '2'])).toEqual([2])
  })

  it('drops the empty and whitespace names Number() would coerce to 0', () => {
    // Number('') and Number('  ') are both 0, not NaN — without the `>= 1` bound these
    // would survive the Number.isInteger check.
    expect(parseAttemptGenerations(['', '   ', '3'])).toEqual([3])
  })

  it('returns an empty list for an empty listing', () => {
    expect(parseAttemptGenerations([])).toEqual([])
  })
})
