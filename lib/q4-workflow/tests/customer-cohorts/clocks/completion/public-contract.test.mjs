import { test, expect } from 'vitest'
import { aggregateLeadTime } from '../../../../customer-cohorts/clocks/completion/leadTime.mjs'

test('shared completion aggregate preserves empty gaps and unsorted immutable durations', () => {
  expect(aggregateLeadTime([])).toEqual({ nDone: 0, medianDays: null, p75Days: null })
  const days = Object.freeze([62, 31])
  expect(aggregateLeadTime(days)).toEqual({ nDone: 2, medianDays: 46.5, p75Days: 62 })
  expect(days).toEqual([62, 31])
})
