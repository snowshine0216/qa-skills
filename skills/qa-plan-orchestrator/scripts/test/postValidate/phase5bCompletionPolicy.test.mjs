import { describe, expect, it } from 'vitest'
import {
  decidePhase5bCompletion,
  Phase5bReviewReturn,
} from '../../lib/postValidate/phase5bCompletionPolicy.mjs'

describe('decidePhase5bCompletion', () => {
  it('announces complete on advance (accept path from decideReviewTransition)', () => {
    expect(decidePhase5bCompletion({
      transition: { action: 'advance' },
    })).toEqual({
      announceComplete: true,
      dispatchNextRound: false,
    })
  })

  it('does not announce and dispatches the next round on self_loop', () => {
    expect(decidePhase5bCompletion({
      transition: { action: 'self_loop' },
    })).toEqual({
      announceComplete: false,
      dispatchNextRound: true,
    })
  })

  it('does neither on missing transition', () => {
    expect(decidePhase5bCompletion({})).toEqual({
      announceComplete: false,
      dispatchNextRound: false,
    })
  })

  it('does neither on unknown transition action', () => {
    expect(decidePhase5bCompletion({
      transition: { action: 'halt' },
    })).toEqual({
      announceComplete: false,
      dispatchNextRound: false,
    })
  })
})

describe('Phase5bReviewReturn', () => {
  it('names the review-return halt', () => {
    const error = new Phase5bReviewReturn()
    expect(error).toBeInstanceOf(Error)
    expect(error.name).toBe('Phase5bReviewReturn')
    expect(error.message).toBe('PHASE5B_REVIEW_RETURN')
  })
})
