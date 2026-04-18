import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { getMaxRounds, getEffectiveMaxRounds, __resetMaxRoundsCache } from '../retryConfig.mjs'
import { getPhaseMaxRounds, __resetPhaseRetryCache } from '../phaseRetryConfig.mjs'

describe('retryConfig - integration with phase-specific limits', () => {
  beforeEach(() => {
    __resetMaxRoundsCache()
    __resetPhaseRetryCache()
  })

  afterEach(() => {
    delete process.env.MAX_PHASE_ROUNDS
    __resetMaxRoundsCache()
    __resetPhaseRetryCache()
  })

  it('should maintain backward compatibility with getMaxRounds', () => {
    expect(getMaxRounds()).toBe(3)

    process.env.MAX_PHASE_ROUNDS = '5'
    __resetMaxRoundsCache()
    expect(getMaxRounds()).toBe(5)
  })

  it('should use phase-specific limits when no global override', () => {
    delete process.env.MAX_PHASE_ROUNDS
    __resetPhaseRetryCache()

    expect(getPhaseMaxRounds('phase4a')).toBe(5)
    expect(getPhaseMaxRounds('phase4b')).toBe(3)
    expect(getPhaseMaxRounds('phase3')).toBe(1)
  })

  it('should respect global override for all phases via getEffectiveMaxRounds', () => {
    process.env.MAX_PHASE_ROUNDS = '2'
    __resetPhaseRetryCache()

    expect(getEffectiveMaxRounds('phase4a')).toBe(2)
    expect(getEffectiveMaxRounds('phase4b')).toBe(2)
    expect(getEffectiveMaxRounds('phase3')).toBe(2)
  })

  it('should handle unknown phases gracefully', () => {
    delete process.env.MAX_PHASE_ROUNDS
    __resetPhaseRetryCache()
    expect(getEffectiveMaxRounds('unknown_phase')).toBe(1)
  })

  it('getEffectiveMaxRounds should use phase-specific defaults without override', () => {
    delete process.env.MAX_PHASE_ROUNDS
    __resetPhaseRetryCache()

    expect(getEffectiveMaxRounds('phase4a')).toBe(5)
    expect(getEffectiveMaxRounds('phase4b')).toBe(3)
  })
})
