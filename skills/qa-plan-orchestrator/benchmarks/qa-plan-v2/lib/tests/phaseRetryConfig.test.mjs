import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { getPhaseMaxRounds, PHASE_RETRY_LIMITS, __resetPhaseRetryCache } from '../phaseRetryConfig.mjs'

describe('phaseRetryConfig', () => {
  beforeEach(() => {
    __resetPhaseRetryCache()
  })

  afterEach(() => {
    delete process.env.MAX_PHASE_ROUNDS
    __resetPhaseRetryCache()
  })

  describe('phase-specific defaults', () => {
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

    it('should return 1 round for unknown phase IDs', () => {
      expect(getPhaseMaxRounds('unknown_phase')).toBe(1)
      expect(getPhaseMaxRounds('phase99')).toBe(1)
      expect(getPhaseMaxRounds('')).toBe(1)
      expect(getPhaseMaxRounds(null)).toBe(1)
      expect(getPhaseMaxRounds(undefined)).toBe(1)
    })
  })

  describe('global override behavior', () => {
    it('should override with MAX_PHASE_ROUNDS when set', () => {
      process.env.MAX_PHASE_ROUNDS = '2'
      expect(getPhaseMaxRounds('phase4a')).toBe(2)
      expect(getPhaseMaxRounds('phase4b')).toBe(2)
      expect(getPhaseMaxRounds('phase3')).toBe(2)
    })

    it('should handle empty MAX_PHASE_ROUNDS as no override', () => {
      process.env.MAX_PHASE_ROUNDS = ''
      expect(getPhaseMaxRounds('phase4a')).toBe(5)
      expect(getPhaseMaxRounds('phase4b')).toBe(3)
    })

    it('should handle undefined MAX_PHASE_ROUNDS as no override', () => {
      delete process.env.MAX_PHASE_ROUNDS
      expect(getPhaseMaxRounds('phase4a')).toBe(5)
      expect(getPhaseMaxRounds('phase4b')).toBe(3)
    })

    it('should ignore invalid MAX_PHASE_ROUNDS values', () => {
      // Non-numeric values
      process.env.MAX_PHASE_ROUNDS = 'invalid'
      __resetPhaseRetryCache()
      expect(getPhaseMaxRounds('phase4a')).toBe(5)

      // NaN
      process.env.MAX_PHASE_ROUNDS = 'NaN'
      __resetPhaseRetryCache()
      expect(getPhaseMaxRounds('phase4a')).toBe(5)

      // Infinity
      process.env.MAX_PHASE_ROUNDS = 'Infinity'
      __resetPhaseRetryCache()
      expect(getPhaseMaxRounds('phase4a')).toBe(5)
    })

    it('should clamp negative values to 1', () => {
      process.env.MAX_PHASE_ROUNDS = '-1'
      __resetPhaseRetryCache()
      expect(getPhaseMaxRounds('phase4a')).toBe(1)

      process.env.MAX_PHASE_ROUNDS = '0'
      __resetPhaseRetryCache()
      expect(getPhaseMaxRounds('phase4a')).toBe(1)
    })

    it('should clamp values above 5 to 5', () => {
      process.env.MAX_PHASE_ROUNDS = '10'
      __resetPhaseRetryCache()
      expect(getPhaseMaxRounds('phase4a')).toBe(5)

      process.env.MAX_PHASE_ROUNDS = '100'
      __resetPhaseRetryCache()
      expect(getPhaseMaxRounds('phase4a')).toBe(5)
    })

    it('should handle decimal values by flooring', () => {
      process.env.MAX_PHASE_ROUNDS = '3.7'
      __resetPhaseRetryCache()
      expect(getPhaseMaxRounds('phase4a')).toBe(3)

      process.env.MAX_PHASE_ROUNDS = '2.1'
      __resetPhaseRetryCache()
      expect(getPhaseMaxRounds('phase4a')).toBe(2)
    })
  })

  describe('caching behavior', () => {
    it('should cache the global override value on first call', () => {
      process.env.MAX_PHASE_ROUNDS = '2'

      // First call should parse and cache
      expect(getPhaseMaxRounds('phase4a')).toBe(2)

      // Change env var but don't reset cache - should still use cached value
      process.env.MAX_PHASE_ROUNDS = '3'
      expect(getPhaseMaxRounds('phase4a')).toBe(2) // Still cached value
      expect(getPhaseMaxRounds('phase4b')).toBe(2) // Still cached value
    })

    it('should pick up env changes after cache reset', () => {
      process.env.MAX_PHASE_ROUNDS = '2'
      expect(getPhaseMaxRounds('phase4a')).toBe(2)

      // Change env var and reset cache
      process.env.MAX_PHASE_ROUNDS = '4'
      __resetPhaseRetryCache()

      // Should now use new value
      expect(getPhaseMaxRounds('phase4a')).toBe(4)
      expect(getPhaseMaxRounds('phase4b')).toBe(4)
    })

    it('should cache "no override" state when env is undefined', () => {
      delete process.env.MAX_PHASE_ROUNDS

      // First call should cache "no override"
      expect(getPhaseMaxRounds('phase4a')).toBe(5)

      // Set env var but don't reset cache - should still use defaults
      process.env.MAX_PHASE_ROUNDS = '2'
      expect(getPhaseMaxRounds('phase4a')).toBe(5) // Still using default
    })

    it('should cache "no override" state when env is empty', () => {
      process.env.MAX_PHASE_ROUNDS = ''

      // First call should cache "no override"
      expect(getPhaseMaxRounds('phase4a')).toBe(5)

      // Set env var but don't reset cache - should still use defaults
      process.env.MAX_PHASE_ROUNDS = '2'
      expect(getPhaseMaxRounds('phase4a')).toBe(5) // Still using default
    })
  })

  describe('PHASE_RETRY_LIMITS export', () => {
    it('should export the correct phase limits map', () => {
      expect(PHASE_RETRY_LIMITS.get('phase4a')).toBe(5)
      expect(PHASE_RETRY_LIMITS.get('phase4b')).toBe(3)
      expect(PHASE_RETRY_LIMITS.get('phase5a')).toBe(3)
      expect(PHASE_RETRY_LIMITS.get('phase5b')).toBe(3)
      expect(PHASE_RETRY_LIMITS.get('phase6')).toBe(3)
      expect(PHASE_RETRY_LIMITS.get('phase3')).toBe(1)
      expect(PHASE_RETRY_LIMITS.get('phase7')).toBe(1)
      expect(PHASE_RETRY_LIMITS.get('unknown')).toBeUndefined()
    })
  })
})