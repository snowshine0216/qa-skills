import { expect, it } from 'vitest'
import { targetSegments } from '../../../lib/dashboard/targets/projection.mjs'

it('returns effective target segments without averaging or retroactive application', () => {
  const result = targetSegments({ start: '2026-10-14', end: '2026-10-22' }, [
    { metricId: 'rtt', unit: 'issues', effectiveDate: '2026-10-15', value: 0.5 },
    { metricId: 'rtt', unit: 'issues', effectiveDate: '2026-10-20', value: 0.8 },
  ])
  expect(result).toEqual([
    { start: '2026-10-14', end: '2026-10-15', target: null },
    { start: '2026-10-15', end: '2026-10-20', target: 0.5 },
    { start: '2026-10-20', end: '2026-10-22', target: 0.8 },
  ])
})

it('includes the inclusive end day and preserves zero as an active target', () => {
  expect(targetSegments({ startDate: '2026-10-14', endDate: '2026-10-15' }, [
    { metricId: 'rtt', unit: 'issues', effectiveDate: '2026-10-14', value: 0 },
  ])).toEqual([{ start: '2026-10-14', end: '2026-10-16', target: 0 }])
})
