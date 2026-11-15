import { it, expect } from 'vitest'
import { wilson } from '../wilson.mjs'

it('computes Wilson95 from exact integer components without intervals for empty cohorts', () => {
  expect(wilson(0, 0)).toBe(null)
  expect(wilson(4, 6)).toMatchObject({ k: 4, n: 6, z: 1.959964 })
  expect(wilson(4, 6).lower).toBeCloseTo(0.299993, 6)
  expect(wilson(4, 6).upper).toBeCloseTo(0.903229, 6)
  expect(wilson(0, 1).lower).toBe(0)
  expect(wilson(1, 1).upper).toBe(1)
})

it('rejects non-integer, negative, inverted and non-finite components', () => {
  for (const [k, n] of [[true, 1], [1.2, 2], [3, 2], [-1, 2], [0, -1], [0, Infinity]]) {
    expect(() => wilson(k, n)).toThrow('INVALID_COMPONENTS')
  }
})
