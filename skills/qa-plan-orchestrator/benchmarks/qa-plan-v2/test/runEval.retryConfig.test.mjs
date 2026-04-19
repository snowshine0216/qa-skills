// Tests for the retry-loop configuration surface of run-eval.mjs:
// - RETRY_PHASES membership (the set of phases that enter the round loop)
// - getMaxRounds() env parsing, clamping, and default behaviour
//
// getMaxRounds is memoized, so tests reset the cache via the test-only
// __resetMaxRoundsCache hook before each assertion that mutates
// process.env.MAX_PHASE_ROUNDS.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  RETRY_PHASES,
  __resetMaxRoundsCache,
  getMaxRounds,
} from '../run-eval.mjs'

describe('RETRY_PHASES', () => {
  it('contains exactly the 5 retry-eligible phases', () => {
    expect([...RETRY_PHASES].sort()).toEqual(
      ['phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6'].sort()
    )
  })

  it('excludes non-retry phases (phase0-3, phase7)', () => {
    for (const p of ['phase0', 'phase1', 'phase2', 'phase3', 'phase7']) {
      expect(RETRY_PHASES.has(p)).toBe(false)
    }
  })
})

describe('getMaxRounds', () => {
  beforeEach(() => {
    __resetMaxRoundsCache()
    delete process.env.MAX_PHASE_ROUNDS
  })

  it('defaults to 3 when MAX_PHASE_ROUNDS is unset', () => {
    expect(getMaxRounds()).toBe(3)
  })

  it('defaults to 3 when MAX_PHASE_ROUNDS is an empty string', () => {
    process.env.MAX_PHASE_ROUNDS = ''
    expect(getMaxRounds()).toBe(3)
  })

  it('returns the parsed integer for a valid in-range value', () => {
    process.env.MAX_PHASE_ROUNDS = '2'
    expect(getMaxRounds()).toBe(2)
  })

  it('clamps values < 1 up to 1', () => {
    process.env.MAX_PHASE_ROUNDS = '0'
    expect(getMaxRounds()).toBe(1)
  })

  it('clamps values > 5 down to 5', () => {
    process.env.MAX_PHASE_ROUNDS = '10'
    expect(getMaxRounds()).toBe(5)
  })

  it('falls back to 3 on non-numeric input', () => {
    process.env.MAX_PHASE_ROUNDS = 'abc'
    expect(getMaxRounds()).toBe(3)
  })

  it('memoizes the result so repeated calls return the same value', () => {
    process.env.MAX_PHASE_ROUNDS = '4'
    expect(getMaxRounds()).toBe(4)
    // Even if the env var changes after the first call, the cached value wins.
    process.env.MAX_PHASE_ROUNDS = '1'
    expect(getMaxRounds()).toBe(4)
  })

  it('memoization emits at most one stderr warning for an invalid value', () => {
    process.env.MAX_PHASE_ROUNDS = 'abc'
    const spy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    try {
      getMaxRounds()
      getMaxRounds()
      getMaxRounds()
      const warningCalls = spy.mock.calls.filter(([msg]) =>
        String(msg).includes('MAX_PHASE_ROUNDS')
      )
      expect(warningCalls.length).toBe(1)
    } finally {
      spy.mockRestore()
    }
  })

  it('re-reads the env after __resetMaxRoundsCache() is called', () => {
    process.env.MAX_PHASE_ROUNDS = '2'
    expect(getMaxRounds()).toBe(2)
    process.env.MAX_PHASE_ROUNDS = '5'
    expect(getMaxRounds()).toBe(2) // still cached
    __resetMaxRoundsCache()
    expect(getMaxRounds()).toBe(5) // now re-read
  })
})
