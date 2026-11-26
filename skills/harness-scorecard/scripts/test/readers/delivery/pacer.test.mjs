// The GitHub search pacer (plan D7): never more than 30 searches in any rolling 60 s, on a fake clock.
import { describe, expect, it } from 'vitest'
import { BLAME_GAP_MS, createPacer, MIN_GAP_MS, minGapFrom, waitMs } from '../../../lib/readers/delivery/pacer.mjs'
import { fakeClock } from './fakeGh.mjs'

const WINDOW = { limit: 30, windowMs: 60000, minGapMs: 0 }

describe('waitMs (pure)', () => {
  it('no wait below the limit; at the limit, until the oldest of the last 30 leaves the window', () => {
    expect(waitMs([], 0, WINDOW)).toBe(0)
    expect(waitMs(Array.from({ length: 29 }, (_, i) => i), 100, WINDOW)).toBe(0)
    const thirty = Array.from({ length: 30 }, (_, i) => i * 100)
    expect(waitMs(thirty, 3000, WINDOW)).toBe(57000)
    expect(waitMs(thirty, 60000, WINDOW)).toBe(0)
  })

  it('does not change its input', () => {
    const stamps = Object.freeze([1, 2, 3])
    expect(() => waitMs(stamps, 10, WINDOW)).not.toThrow()
  })
})

describe('waitMs: minimum gap (GitHub refuses bursts with a secondary rate limit, 2026-11-24 real check)', () => {
  it('waits until minGapMs after the last search started', () => {
    expect(waitMs([1000], 1500, { ...WINDOW, minGapMs: 2500 })).toBe(2000)
    expect(waitMs([1000], 4000, { ...WINDOW, minGapMs: 2500 })).toBe(0)
    expect(waitMs([], 0, { ...WINDOW, minGapMs: 2500 })).toBe(0)
  })

  it('takes the longer of the gap wait and the window wait', () => {
    const thirty = Array.from({ length: 30 }, (_, i) => i * 100)
    expect(waitMs(thirty, 3000, { ...WINDOW, minGapMs: 2500 })).toBe(57000)
  })
})

describe('createPacer on a fake clock', () => {
  it('by default spaces searches at least 2.5 s apart, so a burst never happens', async () => {
    const clock = fakeClock()
    const pace = createPacer({ now: clock.now, sleep: clock.sleep })
    const stamps = []
    for (let i = 0; i < 10; i += 1) {
      await pace()
      stamps.push(clock.now())
      clock.advance(50)
    }
    stamps.slice(1).forEach((at, i) => expect(at - stamps[i]).toBeGreaterThanOrEqual(2500))
  })

  it('100 searches with no gap: at most 30 in any 60 s window, and the first 30 never wait', async () => {
    const clock = fakeClock()
    const pace = createPacer({ now: clock.now, sleep: clock.sleep, minGapMs: 0 })
    const stamps = []
    for (let i = 0; i < 100; i += 1) {
      await pace()
      stamps.push(clock.now())
      clock.advance(50) // the search itself takes a little time
    }
    stamps.forEach((at, i) => {
      const inWindow = stamps.filter((s) => s >= at && s < at + 60000).length
      expect(inWindow).toBeLessThanOrEqual(30)
      if (i >= 30) expect(at - stamps[i - 30]).toBeGreaterThanOrEqual(60000)
    })
    expect(clock.sleeps().length).toBeGreaterThan(0)
    expect(stamps[29] - stamps[0]).toBeLessThan(60000)
  })
})

// Test-only override (the child-process smoke test must not sleep 2.5 s per search): honoured only when
// HARNESS_DELIVERY_MIN_GAP_MS is a whole number ≥ 0; anything else keeps the production gap.
describe('minGapFrom (pure)', () => {
  it('no override: the production gap', () => {
    expect(MIN_GAP_MS).toBe(2500)
    expect(minGapFrom({})).toBe(2500)
    expect(minGapFrom(undefined)).toBe(2500)
  })

  it('a whole number ≥ 0 is taken, 0 included', () => {
    expect(minGapFrom({ HARNESS_DELIVERY_MIN_GAP_MS: '0' })).toBe(0)
    expect(minGapFrom({ HARNESS_DELIVERY_MIN_GAP_MS: '1200' })).toBe(1200)
    expect(minGapFrom({ HARNESS_DELIVERY_MIN_GAP_MS: ' 40 ' })).toBe(40)
  })

  it('anything else is ignored', () => {
    const bad = ['', ' ', '-1', '1.5', 'abc', '10ms', '1e3', '0x10', 'NaN', 'Infinity', '99999999999999999999']
    bad.forEach((value) => expect(minGapFrom({ HARNESS_DELIVERY_MIN_GAP_MS: value }), value).toBe(2500))
  })
})

describe('minGapFrom with a fallback (T8: the blame pacer)', () => {
  it('no override → the given fallback (1 s for blame); an override wins for both pacers', () => {
    expect(BLAME_GAP_MS).toBe(1000)
    expect(minGapFrom({}, BLAME_GAP_MS)).toBe(1000)
    expect(minGapFrom({ HARNESS_DELIVERY_MIN_GAP_MS: 'x' }, BLAME_GAP_MS)).toBe(1000)
    expect(minGapFrom({ HARNESS_DELIVERY_MIN_GAP_MS: '0' }, BLAME_GAP_MS)).toBe(0)
  })
})
