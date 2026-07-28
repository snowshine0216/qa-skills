import { describe, expect, it } from 'vitest'
import {
  UNSATISFIABLE_LOOP_MARKER,
  failureSetSignature,
  isUnsatisfiableRepeat,
  renderUnsatisfiableLoopHalt,
} from '../../lib/postValidate/unsatisfiableLoop.mjs'

const ROUND_1 = [
  'phase5a_fixture_feasibility_gate: dimension "sort-persistence" value "saved" has unresolved equivalence',
  'phase5a_risk_traceability: RISK-1 (P0): coverage \'none\'',
]
const ROUND_2_SAME = [...ROUND_1]
const ROUND_2_REORDERED = [ROUND_1[1], ROUND_1[0]]
const ROUND_2_PROGRESS = [ROUND_1[1]]

describe('failureSetSignature', () => {
  it('is stable across ordering — a reviewer reporting the same set is the same set', () => {
    expect(failureSetSignature(ROUND_1)).toBe(failureSetSignature(ROUND_2_REORDERED))
  })

  it('changes when a failure is cleared', () => {
    expect(failureSetSignature(ROUND_2_PROGRESS)).not.toBe(failureSetSignature(ROUND_1))
  })

  it('changes when a new failure appears', () => {
    expect(failureSetSignature([...ROUND_1, 'a third'])).not.toBe(failureSetSignature(ROUND_1))
  })

  it('collapses duplicates — the same failure twice is one failure', () => {
    expect(failureSetSignature([ROUND_1[0], ROUND_1[0]])).toBe(failureSetSignature([ROUND_1[0]]))
  })

  it('is empty-safe', () => {
    expect(failureSetSignature([])).toBe(failureSetSignature([]))
  })
})

describe('isUnsatisfiableRepeat', () => {
  // The 2026-07-27 pilot's phase 5a: round 2 came back with 22 of the same
  // violations byte-identical, because both gates read coverage_spine.json and
  // the coverage ledger, and NEITHER reads the reviewer's output. Nothing the
  // reviewer can produce clears them, so the remaining three attempts would each
  // have cost ~250K tokens to re-derive the same list.
  it('is true when this round reproduces the previous round exactly', () => {
    expect(isUnsatisfiableRepeat({ previousSignature: failureSetSignature(ROUND_1), failures: ROUND_2_SAME })).toBe(true)
  })

  it('is true when the set matches but the order differs', () => {
    expect(isUnsatisfiableRepeat({ previousSignature: failureSetSignature(ROUND_1), failures: ROUND_2_REORDERED })).toBe(true)
  })

  // Partial progress is still progress: the loop is converging and must be
  // allowed to continue to the attempts cap.
  it('is false when the round cleared even one failure', () => {
    expect(isUnsatisfiableRepeat({ previousSignature: failureSetSignature(ROUND_1), failures: ROUND_2_PROGRESS })).toBe(false)
  })

  it('is false on the first round, when there is nothing to compare against', () => {
    expect(isUnsatisfiableRepeat({ previousSignature: null, failures: ROUND_1 })).toBe(false)
  })

  it('is false for an empty failure list — that is a pass, not a repeat', () => {
    expect(isUnsatisfiableRepeat({ previousSignature: failureSetSignature([]), failures: [] })).toBe(false)
  })
})

describe('renderUnsatisfiableLoopHalt', () => {
  const text = renderUnsatisfiableLoopHalt({ phaseId: 'phase5a', attempt: 2, failures: ROUND_1 })

  it('leads with its own marker, distinct from a normal validation failure', () => {
    expect(text.split('\n')[0]).toBe(UNSATISFIABLE_LOOP_MARKER)
  })

  it('names the phase and the round that repeated', () => {
    expect(text).toContain('phase5a')
    expect(text).toContain('2')
  })

  it('lists the failures that did not move', () => {
    for (const failure of ROUND_1) expect(text).toContain(failure)
  })

  // The halt has to say "--resume will not help", or the operator does exactly
  // that and pays the remaining attempts to learn the same thing.
  it('tells the operator that another round cannot clear these', () => {
    expect(text).toMatch(/--resume/)
    expect(text).toMatch(/will not|cannot|no round/i)
  })
})
