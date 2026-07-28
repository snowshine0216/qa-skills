// Unit tests for review/reviewResume.mjs's pure core, decideResumeAction — what a
// resumed review stage does with the reviewer's output. Extracted from
// review/reviewStage.mjs's runReview, where it was three sequential `if`s
// interleaved with the I/O they guarded and could not be exercised in isolation.
import { describe, it, expect } from 'vitest'
import { decideResumeAction } from '../../lib/review/reviewResume.mjs'

const pass = { verdict: 'PASS', rawScore: 8.4, scores: {}, findings: {} }
const fail = { verdict: 'FAIL', rawScore: 4.1, scores: {}, findings: {} }

describe('decideResumeAction — a PASS', () => {
  it('completes the stage at any iteration, including past the rewrite cap', () => {
    for (const iteration of [0, 1, 2, 3, 9]) {
      expect(decideResumeAction(pass, iteration)).toEqual({ action: 'complete', unparseable: false })
    }
  })
})

describe('decideResumeAction — a parsed FAIL', () => {
  it('resets for another rewrite round while rounds remain', () => {
    expect(decideResumeAction(fail, 0)).toEqual({ action: 'rewrite', unparseable: false })
    expect(decideResumeAction(fail, 2)).toEqual({ action: 'rewrite', unparseable: false })
  })

  it('hands over to the exhaustion flow AT the cap — the boundary is >=, not >', () => {
    expect(decideResumeAction(fail, 3)).toEqual({ action: 'exhausted', unparseable: false })
    expect(decideResumeAction(fail, 4)).toEqual({ action: 'exhausted', unparseable: false })
  })
})

describe('decideResumeAction — unparseable reviewer output', () => {
  // The Task 5 fail-closed fix: unparseable output used to complete the stage
  // silently. It is now treated exactly like a FAIL, and only flagged separately so
  // the run can SAY it could not parse the response.
  it('is never a completion', () => {
    for (const iteration of [0, 1, 2, 3, 9]) {
      expect(decideResumeAction(null, iteration).action).not.toBe('complete')
    }
  })

  it('takes the same rewrite/exhaustion path a FAIL takes, at the same boundary', () => {
    expect(decideResumeAction(null, 2)).toEqual({ action: 'rewrite', unparseable: true })
    expect(decideResumeAction(null, 3)).toEqual({ action: 'exhausted', unparseable: true })
  })

  it('is flagged unparseable, which a parsed FAIL never is', () => {
    expect(decideResumeAction(null, 0).unparseable).toBe(true)
    expect(decideResumeAction(fail, 0).unparseable).toBe(false)
  })
})

describe('decideResumeAction — a verdict that is neither PASS nor FAIL', () => {
  it('is not a completion: only the literal PASS verdict completes the stage', () => {
    // Fail-closed. A reviewer (or a future scorer) returning anything else must
    // not complete the stage by accident.
    expect(decideResumeAction({ verdict: 'INCONCLUSIVE', scores: {} }, 0).action).toBe('rewrite')
    expect(decideResumeAction({ verdict: 'pass', scores: {} }, 0).action).toBe('rewrite')
    expect(decideResumeAction({ scores: {} }, 0).action).toBe('rewrite')
  })

  it('is NOT flagged unparseable — a parsed result with an odd verdict did parse', () => {
    expect(decideResumeAction({ verdict: 'INCONCLUSIVE', scores: {} }, 0).unparseable).toBe(false)
  })
})
