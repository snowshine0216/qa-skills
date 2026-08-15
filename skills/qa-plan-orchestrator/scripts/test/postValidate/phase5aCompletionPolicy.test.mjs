import { describe, expect, it } from 'vitest'
import { decidePhase5aCompletion } from '../../lib/postValidate/phase5aCompletionPolicy.mjs'

describe('decidePhase5aCompletion', () => {
  it('does not announce and dispatches the next round on ordinary self_loop', () => {
    expect(decidePhase5aCompletion({
      shouldCertify: false,
      transition: { action: 'self_loop' },
    })).toEqual({
      announceComplete: false,
      dispatchNextRound: true,
    })
  })

  it('announces and does not dispatch on certified advance', () => {
    expect(decidePhase5aCompletion({
      shouldCertify: true,
      transition: { action: 'advance' },
    })).toEqual({
      announceComplete: true,
      dispatchNextRound: false,
    })
  })

  it('announces and does not dispatch on certified legacy self_loop replay', () => {
    expect(decidePhase5aCompletion({
      shouldCertify: true,
      transition: { action: 'self_loop' },
    })).toEqual({
      announceComplete: true,
      dispatchNextRound: false,
    })
  })
})
