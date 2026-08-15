import { describe, expect, it } from 'vitest'
import { decidePhase5aCompletion } from '../../lib/postValidate/phase5aCompletionPolicy.mjs'

describe('decidePhase5aCompletion', () => {
  it('does not announce and sets haltReason on ordinary self_loop', () => {
    expect(decidePhase5aCompletion({
      shouldCertify: false,
      transition: { action: 'self_loop' },
    })).toEqual({
      announceComplete: false,
      haltReason: 'phase5a-review-return',
    })
  })

  it('announces and does not halt on certified advance', () => {
    expect(decidePhase5aCompletion({
      shouldCertify: true,
      transition: { action: 'advance' },
    })).toEqual({
      announceComplete: true,
      haltReason: null,
    })
  })

  it('announces and does not halt on certified legacy self_loop replay', () => {
    expect(decidePhase5aCompletion({
      shouldCertify: true,
      transition: { action: 'self_loop' },
    })).toEqual({
      announceComplete: true,
      haltReason: null,
    })
  })
})
