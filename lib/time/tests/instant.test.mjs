import { expect, test } from 'vitest'
import { authoritativeInstant } from '../instant.mjs'
import { authoritativeInstant as compatibility, authoritativeObservation } from '../../../skills/qa-progress/scripts/lib/dashboard/calendar/proof-time.mjs'
test.each([
  ['2026-10-27T00:00:00Z', 1793059200000],
  ['2026-10-27T08:00:00+08:00', 1793059200000],
  ['2026-10-27T00:00:00.123000Z', 1793059200123],
  ['2024-02-29T00:00:00Z', 1709164800000],
  ['2026-10-27T00:00:00.123001Z', null],
  ['2026-02-29T00:00:00Z', null], ['2026-04-31T00:00:00Z', null],
  ['2026-10-27T24:00:00Z', null], ['2026-10-27T00:60:00Z', null],
  ['2026-10-27T00:00:60Z', null], ['2026-10-27T00:00:00+24:00', null],
  ['2026-10-27T00:00:00+00:60', null], ['2026-10-27', null],
  ['2026-10-27T00:00:00', null], [null, null], [1793059200000, null]
])('strict zoned instant %s preserves exact result %s', (value, result) => {
  expect(authoritativeInstant(value)).toBe(result)
  expect(compatibility(value)).toBe(result)
})
test('supported precision and literal compatibility observation path remain unchanged', () => {
  const observedAt = '2026-10-27T00:00:00Z'
  expect(compatibility).toBe(authoritativeInstant)
  for (const precision of [null, 'instant', 'timestamp']) expect(authoritativeInstant(observedAt, precision)).toBe(1793059200000)
  for (const precision of ['', 'day', 'date']) expect(authoritativeInstant(observedAt, precision)).toBeNull()
  expect(authoritativeObservation({ observedAt, observedPrecision: 'instant' })).toBe(1793059200000)
  expect(authoritativeObservation({ observedAt, observedPrecision: 'day' })).toBeNull()
  expect(authoritativeObservation(null)).toBeNull()
})
