import { expect, test } from 'vitest'
import { newYorkLowerBound, newYorkWallTime } from '../../lib/core/ny-time.mjs'

// T13-03 (spec (d)): Jira evaluates JQL dates in the profile timezone, America/New_York, so each UTC+8
// instant is written as New York wall time, with DST.
test.each([
  ['2026-10-01T00:00+08:00', '2026-09-30 12:00'],
  ['2026-11-02T00:00+08:00', '2026-11-01 11:00'],
  ['2026-10-19T00:00:00+08:00', '2026-10-18 12:00'],
  ['2026-11-01T13:59:00+08:00', '2026-11-01 01:59'],
  ['2026-11-01T14:00:00+08:00', '2026-11-01 01:00'],
  ['2026-03-08T15:00:00+08:00', '2026-03-08 03:00'],
  ['2026-10-20T00:32:00Z', '2026-10-19 20:32'],
])('T13-03 %s is New York wall time %s', (instant, wallTime) => {
  expect(newYorkWallTime(instant)).toBe(wallTime)
})

test('T13-03 a value that is not an instant with an offset is refused', () => {
  for (const value of ['2026-10-01 00:00', '2026-10-01T00:00', 'not a date', null, undefined]) {
    expect(() => newYorkWallTime(value), String(value)).toThrow('INVALID_INSTANT')
  }
})

// R10: a lower bound that falls in the repeated 01:00–01:59 hour of the DST end is written as the minute before
// it, so the bound never skips the first pass through that hour.
test.each([
  ['2026-11-01T13:30:00+08:00', '2026-11-01 00:59'],
  ['2026-11-01T14:30:00+08:00', '2026-11-01 00:59'],
  ['2026-11-01T12:59:00+08:00', '2026-11-01 00:59'],
  ['2026-11-01T15:00:00+08:00', '2026-11-01 02:00'],
  ['2026-10-01T00:00+08:00', '2026-09-30 12:00'],
  ['2026-11-02T00:00+08:00', '2026-11-01 11:00'],
])('T13-03 R10 lower bound %s is written as %s', (instant, wallTime) => {
  expect(newYorkLowerBound(instant)).toBe(wallTime)
})
