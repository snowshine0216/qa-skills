// skills/qa-browser-test/scripts/test/browser-session/laneAuth.test.mjs
import { describe, it, expect } from 'vitest'
import { resolveLaneAccounts, formatLaneFallbackWarning, effectiveLaneCount } from '../../lib/browser-session/laneAuth.mjs'

describe('resolveLaneAccounts — invalid laneCount fails loud', () => {
  const invalidValues = [0, -1, 2.5, 7, '3', undefined]

  for (const value of invalidValues) {
    it(`throws a LANE_COUNT_INVALID error naming the received value for laneCount=${String(value)}`, () => {
      let thrown
      try {
        resolveLaneAccounts({}, value)
      } catch (err) {
        thrown = err
      }
      expect(thrown).toBeInstanceOf(Error)
      expect(thrown.code).toBe('LANE_COUNT_INVALID')
      expect(thrown.message).toContain(String(value))
    })
  }
})

describe('resolveLaneAccounts', () => {
  it('laneCount === 1 -> serial, no lane accounts needed', () => {
    const result = resolveLaneAccounts({}, 1)
    expect(result).toEqual({ mode: 'serial' })
  })

  it('complete distinct pairs -> parallel with ordered lanes', () => {
    const env = {
      QA_LANE_1_USER: 'alice', QA_LANE_1_PASS: 'secret1',
      QA_LANE_2_USER: 'bob', QA_LANE_2_PASS: 'secret2',
      QA_LANE_3_USER: 'carol', QA_LANE_3_PASS: 'secret3',
    }
    const result = resolveLaneAccounts(env, 3)
    expect(result).toEqual({
      mode: 'parallel',
      lanes: [
        { lane: 1, user: 'alice', passVar: 'QA_LANE_1_PASS' },
        { lane: 2, user: 'bob', passVar: 'QA_LANE_2_PASS' },
        { lane: 3, user: 'carol', passVar: 'QA_LANE_3_PASS' },
      ],
    })
  })

  it('laneCount 5 with 5 distinct pairs -> 5 ordered lanes', () => {
    const env = {}
    for (let k = 1; k <= 5; k++) {
      env[`QA_LANE_${k}_USER`] = `user${k}`
      env[`QA_LANE_${k}_PASS`] = `pass${k}`
    }
    const result = resolveLaneAccounts(env, 5)
    expect(result.mode).toBe('parallel')
    expect(result.lanes).toHaveLength(5)
    expect(result.lanes.map((l) => l.lane)).toEqual([1, 2, 3, 4, 5])
    expect(result.lanes.map((l) => l.user)).toEqual(['user1', 'user2', 'user3', 'user4', 'user5'])
  })

  it('missing user (any k) -> LANE_ACCOUNTS_MISSING naming the exact var', () => {
    const env = {
      QA_LANE_1_USER: 'alice', QA_LANE_1_PASS: 'secret1',
      // QA_LANE_2_USER missing
      QA_LANE_2_PASS: 'secret2',
      QA_LANE_3_USER: 'carol', QA_LANE_3_PASS: 'secret3',
    }
    const result = resolveLaneAccounts(env, 3)
    expect(result.mode).toBe('serial-fallback')
    expect(result.reason.code).toBe('LANE_ACCOUNTS_MISSING')
    expect(result.reason.detail).toContain('QA_LANE_2_USER')
  })

  it('missing pass (any k) -> LANE_ACCOUNTS_MISSING naming the exact var', () => {
    const env = {
      QA_LANE_1_USER: 'alice', QA_LANE_1_PASS: 'secret1',
      QA_LANE_2_USER: 'bob', QA_LANE_2_PASS: 'secret2',
      QA_LANE_3_USER: 'carol',
      // QA_LANE_3_PASS missing
    }
    const result = resolveLaneAccounts(env, 3)
    expect(result.mode).toBe('serial-fallback')
    expect(result.reason.code).toBe('LANE_ACCOUNTS_MISSING')
    expect(result.reason.detail).toContain('QA_LANE_3_PASS')
  })

  it('blank string counts as missing', () => {
    const env = {
      QA_LANE_1_USER: '', QA_LANE_1_PASS: 'secret1',
      QA_LANE_2_USER: 'bob', QA_LANE_2_PASS: '   ',
    }
    const result = resolveLaneAccounts(env, 2)
    expect(result.mode).toBe('serial-fallback')
    expect(result.reason.code).toBe('LANE_ACCOUNTS_MISSING')
    expect(result.reason.detail).toContain('QA_LANE_1_USER')
    expect(result.reason.detail).toContain('QA_LANE_2_PASS')
  })

  it('duplicate users across lanes -> LANE_ACCOUNTS_DUPLICATE naming the colliding lanes + user', () => {
    const env = {
      QA_LANE_1_USER: 'alice', QA_LANE_1_PASS: 'secret1',
      QA_LANE_2_USER: 'alice', QA_LANE_2_PASS: 'secret2',
      QA_LANE_3_USER: 'carol', QA_LANE_3_PASS: 'secret3',
    }
    const result = resolveLaneAccounts(env, 3)
    expect(result.mode).toBe('serial-fallback')
    expect(result.reason.code).toBe('LANE_ACCOUNTS_DUPLICATE')
    expect(result.reason.detail).toEqual([{ user: 'alice', lanes: [1, 2] }])
  })

  it('duplicate detection is whitespace-normalized — " alice " vs "alice" collide', () => {
    const env = {
      QA_LANE_1_USER: ' alice ', QA_LANE_1_PASS: 'secret1',
      QA_LANE_2_USER: 'alice', QA_LANE_2_PASS: 'secret2',
      QA_LANE_3_USER: 'carol', QA_LANE_3_PASS: 'secret3',
    }
    const result = resolveLaneAccounts(env, 3)
    expect(result.mode).toBe('serial-fallback')
    expect(result.reason.code).toBe('LANE_ACCOUNTS_DUPLICATE')
    expect(result.reason.detail).toEqual([{ user: 'alice', lanes: [1, 2] }])
  })

  it('duplicate detection is case-normalized — "Alice" vs "alice" collide', () => {
    const env = {
      QA_LANE_1_USER: 'Alice', QA_LANE_1_PASS: 'secret1',
      QA_LANE_2_USER: 'alice', QA_LANE_2_PASS: 'secret2',
    }
    const result = resolveLaneAccounts(env, 2)
    expect(result.mode).toBe('serial-fallback')
    expect(result.reason.code).toBe('LANE_ACCOUNTS_DUPLICATE')
    expect(result.reason.detail).toEqual([{ user: 'alice', lanes: [1, 2] }])
  })

  it('genuinely distinct users (still distinct after normalization) stay parallel', () => {
    const env = {
      QA_LANE_1_USER: 'alice', QA_LANE_1_PASS: 'secret1',
      QA_LANE_2_USER: 'alicebob', QA_LANE_2_PASS: 'secret2',
    }
    const result = resolveLaneAccounts(env, 2)
    expect(result.mode).toBe('parallel')
    expect(result.lanes.map((l) => l.user)).toEqual(['alice', 'alicebob'])
  })

  it('result contains no password values (sentinel password never serialized)', () => {
    const SENTINEL = 'sentinel-pw-9f3e7c'
    const env = {
      QA_LANE_1_USER: 'alice', QA_LANE_1_PASS: SENTINEL,
      QA_LANE_2_USER: 'bob', QA_LANE_2_PASS: 'secret2',
    }
    const result = resolveLaneAccounts(env, 2)
    expect(result.mode).toBe('parallel')
    expect(JSON.stringify(result)).not.toContain(SENTINEL)
  })

  it('sentinel password never serialized even on the missing-fallback path', () => {
    const SENTINEL = 'sentinel-pw-on-fallback'
    const env = {
      QA_LANE_1_USER: 'alice', QA_LANE_1_PASS: SENTINEL,
      // QA_LANE_2_USER missing entirely
      QA_LANE_2_PASS: 'secret2',
    }
    const result = resolveLaneAccounts(env, 2)
    expect(result.mode).toBe('serial-fallback')
    expect(JSON.stringify(result)).not.toContain(SENTINEL)
  })

  it('sentinel passwords never serialized on the duplicate-fallback path', () => {
    const SENTINEL_1 = 'sentinel-pw-dup-1'
    const SENTINEL_2 = 'sentinel-pw-dup-2'
    const env = {
      QA_LANE_1_USER: 'alice', QA_LANE_1_PASS: SENTINEL_1,
      QA_LANE_2_USER: 'alice', QA_LANE_2_PASS: SENTINEL_2,
    }
    const result = resolveLaneAccounts(env, 2)
    expect(result.mode).toBe('serial-fallback')
    expect(result.reason.code).toBe('LANE_ACCOUNTS_DUPLICATE')
    expect(JSON.stringify(result)).not.toContain(SENTINEL_1)
    expect(JSON.stringify(result)).not.toContain(SENTINEL_2)
  })
})

describe('formatLaneFallbackWarning', () => {
  it('formats a LANE_ACCOUNTS_MISSING reason as a loud one-liner naming the vars', () => {
    const msg = formatLaneFallbackWarning({ code: 'LANE_ACCOUNTS_MISSING', detail: ['QA_LANE_2_USER'] })
    expect(msg).toMatch(/serial/i)
    expect(msg).toContain('QA_LANE_2_USER')
  })

  it('formats a LANE_ACCOUNTS_DUPLICATE reason naming the colliding lanes + user', () => {
    const msg = formatLaneFallbackWarning({
      code: 'LANE_ACCOUNTS_DUPLICATE',
      detail: [{ user: 'alice', lanes: [1, 2] }],
    })
    expect(msg).toMatch(/serial/i)
    expect(msg).toContain('alice')
    expect(msg).toContain('1')
    expect(msg).toContain('2')
  })
})

// CRITICAL 1 (post-checklist-3 review): the narrowing that stops a `serial-fallback` run —
// every lane resolving to the ONE shared default account — from still fanning out across N
// lanes. Callers used to size their fan-out from resolveLaneCount alone.
describe('effectiveLaneCount', () => {
  it('keeps the full lane count only for a genuine parallel decision', () => {
    expect(effectiveLaneCount({ mode: 'parallel', lanes: [] }, 5)).toBe(5)
  })

  it('collapses serial-fallback to exactly one lane, whatever the configured count', () => {
    expect(effectiveLaneCount({ mode: 'serial-fallback', reason: { code: 'LANE_ACCOUNTS_MISSING' } }, 5)).toBe(1)
  })

  it('collapses serial to one lane', () => {
    expect(effectiveLaneCount({ mode: 'serial' }, 1)).toBe(1)
  })

  it('treats a missing/malformed decision as non-parallel (fail closed, never fan out)', () => {
    expect(effectiveLaneCount(null, 5)).toBe(1)
    expect(effectiveLaneCount({}, 5)).toBe(1)
  })
})
