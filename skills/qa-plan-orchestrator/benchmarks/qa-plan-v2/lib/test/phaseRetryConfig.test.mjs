import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { getPhaseMaxRounds, PHASE_RETRY_LIMITS, __resetPhaseRetryCache } from '../phaseRetryConfig.mjs'

describe('phaseRetryConfig', () => {
  beforeEach(() => {
    __resetPhaseRetryCache()
  })

  afterEach(() => {
    delete process.env.MAX_PHASE_ROUNDS
    __resetPhaseRetryCache()
  })

  it('should return 5 rounds for phase4a by default', () => {
    expect(getPhaseMaxRounds('phase4a')).toBe(5)
  })

  it('should return 3 rounds for other retry phases', () => {
    expect(getPhaseMaxRounds('phase4b')).toBe(3)
    expect(getPhaseMaxRounds('phase5a')).toBe(3)
    expect(getPhaseMaxRounds('phase5b')).toBe(3)
    expect(getPhaseMaxRounds('phase6')).toBe(3)
  })

  it('should return 1 round for non-retry phases', () => {
    expect(getPhaseMaxRounds('phase3')).toBe(1)
    expect(getPhaseMaxRounds('phase7')).toBe(1)
  })

  it('should override with MAX_PHASE_ROUNDS when set', () => {
    process.env.MAX_PHASE_ROUNDS = '2'
    __resetPhaseRetryCache()
    expect(getPhaseMaxRounds('phase4a')).toBe(2)
    expect(getPhaseMaxRounds('phase4b')).toBe(2)
  })
})
